import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import type { ChatMessage } from '../../src/domain/chat-messages';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Chat-1';

type Sent = { ok: true; message: ChatMessage } | { ok: false; error: string };

// Anna writes. Ben and Cleo read the room "Crew" (Cleo is deactivated later), Dora is no member of Crew.
async function start(t: TestContext) {
  const app = await startInstalledWebApp(t, 'Admin-Test-123');
  const { installation: { sql }, origin, request, login } = app;
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}'),
      ('Dora', 'Dora', 'Dietz', '${hash}');
    INSERT INTO groups (name) VALUES ('Crew');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname IN ('Anna', 'Ben', 'Cleo') AND g.name = 'Crew';
    INSERT INTO chat_rooms (name) VALUES ('Crewraum');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'write' FROM chat_rooms r, groups g WHERE r.name = 'Crewraum' AND g.name = 'Crew';
  `);
  const id = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const crewRoom = await sql("SELECT id FROM chat_rooms WHERE name = 'Crewraum'");
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const cookieOf = async (nickname: string, secret = password) => {
    const cookie = (await login(nickname, secret)).headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie, `Login of ${nickname} set no cookie`);
    return cookie;
  };
  const connect = (cookie: string) => {
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => socket.disconnect());
    return new Promise<Socket>((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  };
  const send = (socket: Socket, chat: object, body: string, mentions: unknown, clientMessageId = randomUUID()) =>
    socket.timeout(5_000).emitWithAck('chat:send', { chat, clientMessageId, body, mentions }) as Promise<Sent>;
  const history = async (cookie: string, room: string) => {
    const response = await request(`/chat/rooms/${room}/messages`, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    return (await response.json() as { messages: ChatMessage[] }).messages;
  };
  return { ...app, sql, id, crewRoom, general, cookieOf, connect, send, history };
}

test('The server keeps only mentions that the text names and whose account may read the room.', async (t) => {
  const { sql, id, crewRoom, general, cookieOf, connect, send, history } = await start(t);
  const anna = await connect(await cookieOf('Anna'));
  const [ben, cleo, dora, annaId] = [await id('Ben'), await id('Cleo'), await id('Dora'), await id('Anna')];
  const room = { kind: 'room', id: crewRoom };

  const sent = await send(anna, room, 'Hallo @Ben, ihr beiden @Dora und @Anna, aber Cleo nicht', [ben, dora, annaId, cleo, 'x', 7]);
  assert.ok(sent.ok);
  assert.deepEqual(sent.message.mentions, [{ id: ben, nickname: 'Ben', writtenAs: 'Ben' }]);
  assert.equal(await sql('SELECT count(*) FROM chat_message_mentions'), '1');

  // The system room is open to everyone, so Dora may be mentioned there.
  const open = await send(anna, { kind: 'room', id: general }, '@Dora, hallo! @Dora', [dora, dora]);
  assert.ok(open.ok);
  assert.deepEqual(open.message.mentions.map(({ id: account }) => account), [dora]);

  // A deactivated account is not mentioned any more.
  await sql("UPDATE accounts SET status = 'disabled' WHERE nickname = 'Cleo'");
  const afterwards = await send(anna, room, '@Cleo?', [cleo]);
  assert.ok(afterwards.ok);
  assert.deepEqual(afterwards.message.mentions, []);

  // Garbage as the list is no error, the message is stored as plain text.
  const plain = await send(anna, room, '@Ben noch einmal', 'Ben');
  assert.ok(plain.ok);
  assert.deepEqual(plain.message.mentions, []);

  const stored = await history(await cookieOf('Ben'), crewRoom);
  assert.deepEqual(stored.map(({ mentions }) => mentions.length), [1, 0, 0]);
});

test('Direct conversations have no mentions, and a repeated send stores nothing twice.', async (t) => {
  const { sql, id, crewRoom, cookieOf, connect, send } = await start(t);
  const anna = await connect(await cookieOf('Anna'));
  const ben = await id('Ben');

  const direct = await send(anna, { kind: 'direct', accountId: ben }, '@Ben im Privaten', [ben]);
  assert.ok(direct.ok);
  assert.deepEqual(direct.message.mentions, []);
  assert.equal(await sql('SELECT count(*) FROM chat_message_mentions'), '0');

  const clientMessageId = randomUUID();
  const room = { kind: 'room', id: crewRoom };
  const first = await send(anna, room, '@Ben', [ben], clientMessageId);
  const again = await send(anna, room, '@Ben', [ben], clientMessageId);
  assert.ok(first.ok && again.ok);
  assert.equal(first.message.id, again.message.id);
  assert.deepEqual(again.message.mentions.map(({ id: account }) => account), [ben]);
  assert.equal(await sql('SELECT count(*) FROM chat_message_mentions'), '1');
});

test('After a change of nickname the history shows the new name for the stored mention.', async (t) => {
  const { sql, id, crewRoom, cookieOf, connect, send, history } = await start(t);
  const anna = await connect(await cookieOf('Anna'));
  const ben = await id('Ben');
  assert.ok((await send(anna, { kind: 'room', id: crewRoom }, 'Hi @Ben!', [ben])).ok);

  await sql("UPDATE accounts SET nickname = 'Benny' WHERE nickname = 'Ben'");
  const [message] = await history(await cookieOf('Anna'), crewRoom);
  assert.deepEqual(message!.mentions, [{ id: ben, nickname: 'Benny', writtenAs: 'Ben' }]);
  assert.equal(message!.body, 'Hi @Ben!');
});

test('Removing a message by moderation removes its mentions, and switching the function off stores none.', async (t) => {
  const { sql, id, crewRoom, cookieOf, connect, send, request, origin } = await start(t);
  const anna = await connect(await cookieOf('Anna'));
  const ben = await id('Ben');
  const sent = await send(anna, { kind: 'room', id: crewRoom }, '@Ben', [ben]);
  assert.ok(sent.ok);
  assert.equal(await sql('SELECT count(*) FROM chat_message_mentions'), '1');

  const admin = await cookieOf('Admin', 'Admin-Test-123');
  const removed = await request(`/chat/rooms/${crewRoom}/messages/${sent.message.id}`, { method: 'DELETE', headers: { Cookie: admin, Origin: origin } });
  assert.equal(removed.status, 200);
  assert.equal(await sql('SELECT count(*) FROM chat_message_mentions'), '0');

  await sql("UPDATE installation SET disabled_features = ARRAY['mentions']");
  const off = await send(anna, { kind: 'room', id: crewRoom }, '@Ben', [ben]);
  assert.ok(off.ok);
  assert.deepEqual(off.message.mentions, []);
  assert.equal(await sql('SELECT count(*) FROM chat_message_mentions'), '0');
});

test('Being mentioned does not keep an account from being deleted, and the message stays.', async (t) => {
  const { sql, id, cookieOf, connect, send, request, origin } = await start(t);
  const anna = await connect(await cookieOf('Anna'));
  const dora = await id('Dora');
  assert.ok((await send(anna, { kind: 'room', id: await sql('SELECT id FROM chat_rooms WHERE is_system') }, '@Dora', [dora])).ok);
  assert.equal(await sql('SELECT count(*) FROM chat_message_mentions'), '1');

  const admin = await cookieOf('Admin', 'Admin-Test-123');
  const deleted = await request(`/admin/api/participants/${dora}`, {
    method: 'POST', headers: { Cookie: admin, Origin: origin }, body: new URLSearchParams({ intent: 'delete' }),
  });
  assert.equal(deleted.status, 200);
  assert.equal(await sql('SELECT count(*) FROM chat_message_mentions'), '0');
  assert.equal(await sql("SELECT count(*) FROM chat_messages WHERE body = '@Dora'"), '1');
});

test('The suggestion list names the other active accounts that may read the room, and only for those who may.', async (t) => {
  const { sql, id, crewRoom, general, cookieOf, request } = await start(t);
  await sql("UPDATE accounts SET status = 'disabled' WHERE nickname = 'Cleo'");
  const list = async (nickname: string, room: string) => {
    const response = await request(`/chat/rooms/${room}/mentionable`, { headers: { Cookie: await cookieOf(nickname) } });
    return { status: response.status, people: response.status === 200 ? (await response.json() as { people: { id: string; nickname: string }[] }).people : [] };
  };
  // In Crewraum: Ben and the admin, who reads every room. Anna asks, Cleo is deactivated and Dora is no member.
  assert.deepEqual((await list('Anna', crewRoom)).people.map(({ nickname }) => nickname), ['Admin', 'Ben']);
  assert.deepEqual((await list('Anna', general)).people.map(({ nickname }) => nickname).sort(), ['Admin', 'Ben', 'Dora']);
  assert.equal((await list('Dora', crewRoom)).status, 404);
  assert.equal((await list('Anna', '999999')).status, 404);
  assert.ok(await id('Ben'));
});
