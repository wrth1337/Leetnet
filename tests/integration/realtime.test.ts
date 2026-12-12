import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { databaseClient, startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Live-1';

// `headers` are sent with the WebSocket upgrade, as a browser sends cookie and origin.
function connect(t: TestContext, origin: string, headers: Record<string, string>) {
  const socket = io(origin, { transports: ['websocket'], extraHeaders: headers, reconnection: false, forceNew: true });
  t.after(() => socket.disconnect());
  return new Promise<Socket>((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

const join = (socket: Socket, chat: unknown) => socket.timeout(5_000).emitWithAck('chat:join', chat);
const notFound = { ok: false, error: 'not-found' };

test('Socket.IO nimmt nur die Sitzung aktiver Konten von der eigenen Seite an und stellt nur lesbare Räume zu.', async (t) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'),
      ('Cleo', 'Cleo', 'Claus', '${hash}'), ('Dora', 'Dora', 'Dahl', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Cleo' AND g.name = 'Orga';
    INSERT INTO chat_rooms (name) VALUES ('Orga-intern');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'read' FROM chat_rooms r, groups g WHERE r.name = 'Orga-intern' AND g.name = 'Orga';
  `);
  const accountId = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const internal = await sql("SELECT id FROM chat_rooms WHERE name = 'Orga-intern'");
  // Anna and Ben have a direct conversation; it only exists together with a message.
  const [anna, ben] = [await accountId('Anna'), await accountId('Ben')];
  await sql(`
    BEGIN;
    INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (LEAST(${anna}, ${ben}), GREATEST(${anna}, ${ben}));
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body)
      SELECT ${anna}, id, '00000000-0000-4000-8000-000000000001', 'Hallo' FROM direct_conversations;
    COMMIT;
  `);
  const direct = await sql('SELECT id FROM direct_conversations');

  const cookieOf = async (nickname: string, secret = password) => {
    const response = await login(nickname, secret);
    const cookie = response.headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie, `Login of ${nickname} set no cookie`);
    return cookie;
  };
  const annaCookie = await cookieOf('Anna');
  const as = (cookie: string) => connect(t, origin, { Cookie: cookie, Origin: origin });

  await t.test('Eine gültige Sitzung verbindet.', async () => {
    assert.equal((await as(annaCookie)).connected, true);
  });

  await t.test('Der Verbindungsaufbau verlängert die Sitzung.', async () => {
    await sql("UPDATE sessions SET expires_at = CURRENT_TIMESTAMP + INTERVAL '22 hours'");
    await as(annaCookie);
    assert.equal(await sql("SELECT count(*) FROM sessions WHERE expires_at > CURRENT_TIMESTAMP + INTERVAL '23 hours 54 minutes'"), '1');
  });

  await t.test('Ohne gültige Sitzung gibt es keine Verbindung.', async () => {
    await assert.rejects(connect(t, origin, { Origin: origin }), /unauthorized/);
    await assert.rejects(as(`lantern_session=${'a'.repeat(43)}`), /unauthorized/);
  });

  await t.test('Ein deaktiviertes Konto wird trotz bestehender Sitzung abgewiesen.', async () => {
    const cookie = await cookieOf('Dora');
    await sql("UPDATE accounts SET status = 'disabled' WHERE nickname = 'Dora'");
    await assert.rejects(as(cookie), /unauthorized/);
  });

  await t.test('Fremde und fehlende Origin werden trotz gültiger Sitzung abgewiesen.', async () => {
    for (const foreign of ['http://evil.example', origin.replace('http:', 'https:'), undefined]) {
      await assert.rejects(connect(t, origin, { Cookie: annaCookie, ...(foreign && { Origin: foreign }) }), /websocket error/);
    }
  });

  const annaSocket = await as(annaCookie);
  const benSocket = await as(await cookieOf('Ben'));
  const cleoSocket = await as(await cookieOf('Cleo'));
  const adminSocket = await as(await cookieOf('Admin', 'Admin-Test-123'));

  await t.test('Beitreten kann nur, wer den Raum lesen darf; unbekannt und verboten sehen gleich aus.', async () => {
    // Direct conversations have no channel, so nobody joins one, whether taking part or not.
    const conversation = { kind: 'direct', id: direct };
    for (const socket of [annaSocket, benSocket, cleoSocket, adminSocket]) {
      assert.deepEqual(await join(socket, conversation), notFound);
    }

    const room = { kind: 'room', id: internal };
    assert.deepEqual(await join(annaSocket, room), notFound);
    assert.deepEqual(await join(cleoSocket, room), { ok: true });
    assert.deepEqual(await join(adminSocket, room), { ok: true });
    assert.deepEqual(await join(annaSocket, { kind: 'room', id: general }), { ok: true });

    for (const invalid of [{ kind: 'room', id: '999999' }, { kind: 'room', id: '1 OR 1=1' }, { kind: 'account', id: ben }, null]) {
      assert.deepEqual(await join(annaSocket, invalid), notFound, JSON.stringify(invalid));
    }
  });

  await t.test('Eine Veröffentlichung erreicht nur Verbindungen, die den Raum lesen dürfen, auch ohne eigenen Beitritt.', async () => {
    // Fresh connections: the server joined their channels on its own.
    const sockets = {
      anna: await as(annaCookie),
      ben: await as(await cookieOf('Ben')),
      cleo: await as(await cookieOf('Cleo')),
      admin: await as(await cookieOf('Admin', 'Admin-Test-123')),
    };
    const received: string[] = [];
    for (const [name, socket] of Object.entries(sockets)) socket.on('test:message', (text: string) => received.push(`${name}:${text}`));
    const publish = async (id: string, text: string) => {
      const response = await request('/test-realtime', { method: 'POST', body: JSON.stringify({ id, text }) });
      assert.equal(response.status, 204);
    };
    await publish(internal, 'intern');
    await publish(general, 'alle');
    // A round trip on every connection: everything published before has arrived by then.
    await Promise.all(Object.values(sockets).map((socket) => join(socket, null)));

    assert.deepEqual(received.sort(), [
      'admin:alle', 'admin:intern',
      'anna:alle',
      'ben:alle',
      'cleo:alle', 'cleo:intern',
    ]);
  });
});

test('Abgelaufene Sitzungen werden gelöscht und ihre Verbindungen getrennt.', async (t) => {
  const { installation: { sql }, origin, login } = await startInstalledWebApp(
    t, 'Admin-Test-123', { env: { LANTERN_SESSION_SWEEP_SECONDS: '1' } },
  );
  const cookieOf = async () => (await login('Admin', 'Admin-Test-123')).headers.getSetCookie()[0]!.split(';')[0]!;
  const open = async (cookie: string) => {
    const socket = await connect(t, origin, { Cookie: cookie, Origin: origin });
    return { socket, closed: new Promise<string>((resolve) => socket.once('disconnect', resolve)) };
  };
  const [expiring, staying] = [await cookieOf(), await cookieOf()];
  await cookieOf(); // A third session that no connection uses.
  const gone = await open(expiring);
  const kept = await open(staying);

  // Expire all sessions but the newer connected one.
  const keptHash = createHash('sha256').update(staying.slice(staying.indexOf('=') + 1)).digest('hex');
  await sql(`UPDATE sessions SET expires_at = CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE token_hash <> '\\x${keptHash}'`);

  const timeout = new Promise<string>((resolve) => setTimeout(() => resolve('still open'), 10_000).unref());
  assert.equal(await Promise.race([gone.closed, timeout]), 'io server disconnect');
  assert.equal(await sql('SELECT count(*) FROM sessions'), '1');
  assert.deepEqual(await join(kept.socket, null), notFound);
  assert.equal(kept.socket.connected, true);
  await assert.rejects(open(expiring), /unauthorized/);
});

test('Eine Abmeldung während des Verbindungsaufbaus weist die Verbindung ab.', async (t) => {
  const { installation: { sql }, database, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const Cookie = (await login('Admin', 'Admin-Test-123')).headers.getSetCookie()[0]!.split(';')[0]!;
  // The connection reads the session first and then the rooms, where the lock holds it.
  const holder = await databaseClient(t, database);
  await holder.query('BEGIN; LOCK TABLE chat_rooms IN ACCESS EXCLUSIVE MODE');
  const connecting = connect(t, origin, { Cookie, Origin: origin }).then(() => 'connected', (error: Error) => error.message);
  const deadline = Date.now() + 4_000;
  while (await sql(
    "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
  ) === '0') {
    assert.ok(Date.now() < deadline, 'The connection never reached the rooms.');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal((await request('/logout', { method: 'POST', headers: { Cookie, Origin: origin } })).status, 303);
  await holder.query('COMMIT');
  assert.equal(await connecting, 'unauthorized');
});
