// Runs the Socket.IO server inside the test process, so the queries of a channel refresh can be counted.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { sessionCookieName, signIn } from '../../src/server/accounts/sessions';
import { getDatabasePool } from '../../src/server/database';
import { accountChannel, roomChannel } from '../../src/server/realtime/channels';
import { refreshRoomChannels } from '../../src/server/realtime/refresh';
import { attachRealtime } from '../../src/server/realtime/socket-server';
import { copiedDatabase } from '../fixtures/web-app';

const password = 'Passwort-Verteiler-1';

test('Recomputing the room fan-out needs no more queries for many connections.', async (t) => {
  const { installation: { sql }, database, drop } = await copiedDatabase('Admin-Test-123');
  Object.assign(process.env, database);
  const pool = getDatabasePool();
  const httpServer = createServer();
  const server = attachRealtime(httpServer);
  const clients: Socket[] = [];
  t.after(async () => {
    for (const client of clients) client.disconnect();
    await server.close();
    await pool.end();
    await drop();
  });
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const origin = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;

  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname IN ('Anna', 'Cleo') AND g.name = 'Orga';
    INSERT INTO chat_rooms (name) VALUES ('Orga-intern');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'read' FROM chat_rooms r, groups g WHERE r.name = 'Orga-intern' AND g.name = 'Orga';
  `);
  const accountId = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, ben, cleo] = [await accountId('Anna'), await accountId('Ben'), await accountId('Cleo')];
  const general = roomChannel(await sql('SELECT id FROM chat_rooms WHERE is_system'));
  const internal = roomChannel(await sql("SELECT id FROM chat_rooms WHERE name = 'Orga-intern'"));

  const sessionOf = async (nickname: string) => {
    const result = await signIn(nickname, password, '127.0.0.1');
    assert.ok(typeof result === 'object', `Login of ${nickname} failed: ${String(result)}`);
    return result.token;
  };
  const connect = async (token: string) => {
    const client = io(origin, {
      transports: ['websocket'], reconnection: false, forceNew: true,
      extraHeaders: { Cookie: `${sessionCookieName}=${token}`, Origin: origin },
    });
    clients.push(client);
    await new Promise<void>((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });
    return server.sockets.sockets.get(client.id!)!;
  };
  // The room channels of every open connection of one account, without duplicates.
  const channelsOf = (id: string) => [...server.sockets.sockets.values()]
    .filter((socket) => socket.rooms.has(accountChannel(id)))
    .map((socket) => [general, internal].filter((channel) => socket.rooms.has(channel)).join(','));
  const distinct = (id: string) => [...new Set(channelsOf(id))];

  // Counts what the refresh sends to PostgreSQL; every query of the server goes through pool.query. Only those of
  // the refresh: a connection that just opened and the presence batches query on their own, at any time.
  const counted = new AsyncLocalStorage<true>();
  let queries = 0;
  const query = pool.query.bind(pool) as (...args: unknown[]) => unknown;
  pool.query = ((...args: unknown[]) => {
    if (counted.getStore()) queries++;
    return query(...args);
  }) as typeof pool.query;
  const queriesOf = async (accounts: Parameters<typeof refreshRoomChannels>[0]) => {
    queries = 0;
    await counted.run(true, () => refreshRoomChannels(accounts));
    return queries;
  };

  await connect(await sessionOf('Anna'));
  const forOne = await queriesOf('all');
  assert.ok(forOne > 0, 'the refresh reads from the database');

  // Many sessions and several connections per session.
  const annaToken = await sessionOf('Anna');
  const signedOut = await sessionOf('Cleo');
  const tokens = [annaToken, signedOut];
  for (const nickname of ['Anna', 'Ben', 'Cleo']) {
    for (let count = 0; count < 5; count++) tokens.push(await sessionOf(nickname));
  }
  for (const token of tokens) {
    await connect(token);
    await connect(token);
  }
  const ended = [...server.sockets.sockets.values()].filter((socket) => socket.data.token === signedOut);
  assert.equal(server.sockets.sockets.size, 35);
  assert.equal(ended.length, 2);

  // Anna loses the internal room and Cleo one session, while both stay connected otherwise.
  await sql(`DELETE FROM group_memberships WHERE account_id = ${anna};
             DELETE FROM sessions WHERE token_hash = sha256('${signedOut}'::bytea)`);
  assert.equal(await queriesOf('all'), forOne);
  assert.deepEqual(distinct(anna), [general]);
  assert.deepEqual(distinct(ben), [general]);
  assert.deepEqual(distinct(cleo), [`${general},${internal}`]);
  assert.deepEqual(ended.map((socket) => socket.connected), [false, false]);
  assert.equal(server.sockets.sockets.size, 33);

  // The same for a refresh of single accounts: a new grant reaches them, others stay untouched.
  await sql(`INSERT INTO group_memberships (account_id, group_id) SELECT ${ben}, id FROM groups WHERE name = 'Orga'`);
  assert.equal(await queriesOf([ben, cleo]), forOne);
  assert.deepEqual(distinct(ben), [`${general},${internal}`]);
  assert.deepEqual(distinct(anna), [general]);
});
