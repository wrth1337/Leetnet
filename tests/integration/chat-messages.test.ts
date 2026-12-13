import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import type { ChatMessage } from '../../src/domain/chat-messages';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Chat-1';

type History = { messages: ChatMessage[]; complete: boolean };
type Sent = { ok: true; message: ChatMessage } | { ok: false; error: string };

async function start(t: TestContext) {
  const app = await startInstalledWebApp(t, 'Admin-Test-123');
  const { installation: { sql }, origin, request, login } = app;
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}');
    INSERT INTO groups (name) VALUES ('Leser');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Anna' AND g.name = 'Leser';
    INSERT INTO chat_rooms (name) VALUES ('Nur lesen'), ('Leer');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'read' FROM chat_rooms r, groups g WHERE r.name IN ('Nur lesen', 'Leer') AND g.name = 'Leser';
  `);
  const roomId = (name: string) => sql(`SELECT id FROM chat_rooms WHERE name = '${name}'`);
  const cookieOf = async (nickname: string) => {
    const response = await login(nickname, password);
    const cookie = response.headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie, `Login of ${nickname} set no cookie`);
    return cookie;
  };
  const history = (cookie: string | null, room: string, before?: string) =>
    request(`/chat/rooms/${room}/messages${before ? `?before=${before}` : ''}`, { headers: cookie ? { Cookie: cookie } : {} });
  const read = async (cookie: string, room: string, before?: string) => {
    const response = await history(cookie, room, before);
    assert.equal(response.status, 200);
    return await response.json() as History;
  };
  const connect = (cookie: string) => {
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => socket.disconnect());
    return new Promise<Socket>((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  };
  return { ...app, sql, roomId, cookieOf, history, read, connect, general: await sql('SELECT id FROM chat_rooms WHERE is_system') };
}

const send = (socket: Socket, room: string, body: unknown, clientMessageId: string = randomUUID()) =>
  socket.timeout(5_000).emitWithAck('chat:send', { chat: { kind: 'room', id: room }, clientMessageId, body }) as Promise<Sent>;

// A round trip: everything published before has arrived by then.
const settle = (...sockets: Socket[]) => Promise.all(sockets.map((socket) => socket.timeout(5_000).emitWithAck('chat:join', null)));

function collect(socket: Socket) {
  const received: ChatMessage[] = [];
  socket.on('chat:message', ({ message }: { message: ChatMessage }) => received.push(message));
  return received;
}

test('Der Verlauf liefert die jüngsten 20 Nachrichten und davor liegende, auch bei gleichen Zeitstempeln.', async (t) => {
  const { sql, roomId, cookieOf, history, read, general } = await start(t);
  const anna = await cookieOf('Anna');
  const ben = await cookieOf('Ben');
  const [empty, readOnly] = [await roomId('Leer'), await roomId('Nur lesen')];
  // One transaction: all messages of a room carry the same timestamp.
  const fill = (room: string, count: number) => sql(`
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
      SELECT a.id, ${room}, gen_random_uuid(), 'Nummer ' || n FROM accounts a, generate_series(1, ${count}) n
      WHERE a.nickname = 'Anna' ORDER BY n`);

  assert.deepEqual(await read(anna, empty), { messages: [], complete: true });

  await fill(readOnly, 20);
  const exactlyOnePage = await read(anna, readOnly);
  assert.equal(exactlyOnePage.messages.length, 20);
  assert.equal(exactlyOnePage.complete, true);

  await fill(general, 25);
  const newest = await read(anna, general);
  assert.deepEqual(newest.messages.map((message) => message.body), Array.from({ length: 20 }, (_, index) => `Nummer ${index + 6}`));
  assert.equal(newest.complete, false);
  assert.equal(new Set(newest.messages.map((message) => message.createdAt)).size, 1);
  assert.deepEqual(newest.messages[0]!.sender, { id: await sql("SELECT id FROM accounts WHERE nickname = 'Anna'"), nickname: 'Anna', isAdmin: false, initials: 'AA' });
  const older = await read(anna, general, newest.messages[0]!.id);
  assert.deepEqual(older.messages.map((message) => message.body), ['Nummer 1', 'Nummer 2', 'Nummer 3', 'Nummer 4', 'Nummer 5']);
  assert.equal(older.complete, true);

  // A cursor must name a message of this room.
  for (const cursor of ['abc', '999999', exactlyOnePage.messages[0]!.id]) {
    assert.equal((await history(anna, general, cursor)).status, 400, cursor);
  }
  assert.equal((await history(null, general)).status, 401);
  // Unreadable and unknown rooms look the same.
  for (const room of [readOnly, '999999', 'abc']) assert.equal((await history(ben, room)).status, 404, room);
});

test('Gesendete Nachrichten werden einmal gespeichert und erst danach an die Leser verteilt.', async (t) => {
  const { sql, roomId, cookieOf, read, connect, general } = await start(t);
  const anna = await cookieOf('Anna');
  const sender = await connect(anna);
  const ben = await connect(await cookieOf('Ben'));
  const cleo = await connect(await cookieOf('Cleo'));
  const readOnly = await roomId('Nur lesen');
  const received = { sender: collect(sender), ben: collect(ben), cleo: collect(cleo) };
  const count = () => sql('SELECT count(*) FROM chat_messages');

  const clientMessageId = randomUUID();
  const result = await send(sender, general, '  Hallo zusammen \n', clientMessageId);
  assert.ok(result.ok);
  assert.equal(result.message.body, 'Hallo zusammen');
  assert.equal(result.message.clientMessageId, clientMessageId);
  assert.equal(result.message.id, await sql('SELECT id FROM chat_messages'));
  await settle(sender, ben, cleo);
  for (const [name, messages] of Object.entries(received)) assert.deepEqual(messages, [result.message], name);

  await t.test('Eine Wiederholung mit gleicher Sende-ID speichert und verteilt nicht erneut.', async () => {
    const repeated = await send(sender, general, 'Hallo zusammen', clientMessageId);
    assert.deepEqual(repeated, result);
    await settle(sender, ben, cleo);
    assert.equal(await count(), '1');
    assert.equal(received.ben.length, 1);
    // The same send id does not move into another chat, even where the sender may write.
    await sql(`UPDATE chat_room_grants SET access = 'write' WHERE room_id = ${readOnly}`);
    assert.deepEqual(await send(sender, readOnly, 'Hallo', clientMessageId), { ok: false, error: 'invalid' });
    await sql(`UPDATE chat_room_grants SET access = 'read' WHERE room_id = ${readOnly}`);
    assert.equal(await count(), '1');
  });

  await t.test('Gleichzeitige Wiederholungen speichern und verteilen die Nachricht nur einmal.', async () => {
    const parallelId = randomUUID();
    const before = received.ben.length;
    const [first, second] = await Promise.all([0, 1].map(() => send(sender, general, 'Doppelt', parallelId)));
    assert.ok(first!.ok);
    assert.deepEqual(second, first);
    await settle(sender, ben, cleo);
    assert.equal(received.ben.length, before + 1);
    assert.equal(await sql(`SELECT count(*) FROM chat_messages WHERE client_message_id = '${parallelId}'`), '1');
    await sql(`DELETE FROM chat_messages WHERE client_message_id = '${parallelId}'`);
    for (const messages of Object.values(received)) messages.pop();
  });

  await t.test('Ohne Leserecht, ohne Schreibrecht und mit ungültigem Inhalt wird nichts gespeichert.', async () => {
    assert.deepEqual(await send(ben, readOnly, 'Darf ich?'), { ok: false, error: 'not-found' });
    assert.deepEqual(await send(sender, readOnly, 'Darf ich?'), { ok: false, error: 'forbidden' });
    assert.deepEqual(await send(ben, '999999', 'Hallo'), { ok: false, error: 'not-found' });
    for (const body of ['   ', 42]) {
      assert.deepEqual(await send(ben, general, body), { ok: false, error: 'invalid' }, String(body).slice(0, 10));
    }
    assert.deepEqual(await send(ben, general, 'a'.repeat(2001)), { ok: false, error: 'too-long' });
    assert.deepEqual(await send(ben, general, 'Hallo', 'keine-uuid'), { ok: false, error: 'invalid' });
    assert.equal(await count(), '1');
  });

  await t.test('Bei einem Speicherfehler sieht niemand die Nachricht; der nächste Versuch gelingt.', async () => {
    await sql(`
      CREATE FUNCTION test_reject_message() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Storage failed.'; END $$;
      CREATE TRIGGER test_reject_message AFTER INSERT ON chat_messages
        FOR EACH ROW EXECUTE FUNCTION test_reject_message();
    `);
    const retryId = randomUUID();
    assert.deepEqual(await send(sender, general, 'Zweite', retryId), { ok: false, error: 'unavailable' });
    await settle(sender, ben, cleo);
    assert.equal(await count(), '1');
    assert.equal(received.ben.length, 1);
    assert.equal((await read(anna, general)).messages.length, 1);

    await sql('DROP TRIGGER test_reject_message ON chat_messages; DROP FUNCTION test_reject_message()');
    const retried = await send(sender, general, 'Zweite', retryId);
    assert.ok(retried.ok);
    await settle(sender, ben, cleo);
    assert.deepEqual(received.ben.map((message) => message.body), ['Hallo zusammen', 'Zweite']);
  });

  await t.test('Mit beendeter Sitzung wird nicht gespeichert und die Verbindung getrennt.', async () => {
    const disconnected = new Promise((resolve) => ben.once('disconnect', resolve));
    await sql("DELETE FROM sessions WHERE account_id = (SELECT id FROM accounts WHERE nickname = 'Ben')");
    // The server may close the connection before the acknowledgement arrives.
    await send(ben, general, 'Noch da?').then((reply) => assert.equal(reply.ok, false), () => undefined);
    await disconnected;
    assert.equal(await count(), '2');
  });
});
