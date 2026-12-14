import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import type { ChatListEntry } from '../../src/domain/chat-list';
import type { ChatMessage } from '../../src/domain/chat-messages';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Only admins delete room messages; content and preview are removed everywhere afterwards.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}');
    INSERT INTO chat_rooms (name) VALUES ('Intern');
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
      SELECT a.id, r.id, gen_random_uuid(), 'Raumtext' FROM accounts a, chat_rooms r
      WHERE a.nickname = 'Anna' AND r.is_system;
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
      SELECT a.id, r.id, gen_random_uuid(), 'Interntext' FROM accounts a, chat_rooms r
      WHERE a.nickname = 'Anna' AND r.name = 'Intern';
    WITH created AS (INSERT INTO direct_conversations (first_account_id, second_account_id)
      SELECT min(id), max(id) FROM accounts WHERE nickname IN ('Anna', 'Ben') RETURNING id)
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body)
      SELECT a.id, created.id, gen_random_uuid(), 'Privattext' FROM accounts a, created WHERE a.nickname = 'Anna';
  `);
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const intern = await sql(`SELECT id FROM chat_rooms WHERE name = 'Intern'`);
  const messageId = (body: string) => sql(`SELECT id FROM chat_messages WHERE body = '${body}'`);
  const [roomMessage, internMessage, directMessage] =
    [await messageId('Raumtext'), await messageId('Interntext'), await messageId('Privattext')];

  const signIn = async (nickname: string, password = 'Passwort-Chat-1') =>
    (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
  const anna = await signIn('Anna');
  const admin = await signIn('Admin', 'Admin-Test-123');
  const remove = async (cookie: string, room: string, message: string, from = origin) => (await request(
    `/chat/rooms/${room}/messages/${message}`, { method: 'DELETE', headers: { Cookie: cookie, Origin: from } },
  )).status;
  const stored = () => sql('SELECT count(*) FROM chat_messages WHERE removed_at IS NULL');

  const connect = async (cookie: string) => {
    const socket: Socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => { socket.close(); });
    await new Promise<void>((resolve, reject) => { socket.once('connect', () => resolve()); socket.once('connect_error', reject); });
    return socket;
  };
  const reader = await connect(anna);
  const events: unknown[] = [];
  reader.on('chat:removed', (event: unknown) => events.push(event));

  // Participants may not moderate, not even their own messages; an unreadable room stays unknown.
  assert.equal(await remove(anna, general, roomMessage), 403);
  assert.equal(await remove(anna, intern, internMessage), 404);
  assert.equal(await remove(admin, general, roomMessage, 'http://fremd.test'), 403);
  assert.equal((await request(`/chat/rooms/${general}/messages/${roomMessage}`,
    { method: 'DELETE', headers: { Origin: origin } })).status, 401);
  // A direct message and a message of another room cannot be reached through a room.
  assert.equal(await remove(admin, general, directMessage), 404);
  assert.equal(await remove(admin, general, internMessage), 404);
  assert.equal(await remove(admin, general, 'abc'), 404);
  assert.equal(await remove(admin, 'abc', roomMessage), 404);
  assert.equal(await stored(), '3');

  const delivered = new Promise<unknown>((resolve) => reader.once('chat:removed', resolve));
  assert.equal(await remove(admin, general, roomMessage), 200);
  assert.deepEqual(await delivered, { chat: { kind: 'room', id: general }, messageId: roomMessage });
  const removedAt = () => sql(`SELECT removed_at FROM chat_messages WHERE id = ${roomMessage}`);
  const first = await removedAt();
  assert.notEqual(first, '');
  // Repeating it succeeds and changes nothing.
  assert.equal(await remove(admin, general, roomMessage), 200);
  assert.equal(await removedAt(), first);
  assert.equal(await sql(`SELECT body IS NULL FROM chat_messages WHERE id = ${roomMessage}`), 't');

  // A reader of "Allgemein" gets nothing about a room it cannot read.
  assert.equal(await remove(admin, intern, internMessage), 200);
  await reader.emitWithAck('chat:join', { kind: 'room', id: general });
  assert.equal(events.length, 1);

  const history = await request(`/chat/rooms/${general}/messages`, { headers: { Cookie: anna } });
  const { messages } = await history.json() as { messages: ChatMessage[] };
  assert.deepEqual(messages.map(({ id, body, sender }) => [id, body, sender.nickname]), [[roomMessage, null, 'Anna']]);
  const list = await request('/chat/list', { headers: { Cookie: anna } });
  const { chats } = await list.json() as { chats: ChatListEntry[] };
  assert.equal(chats.find((entry) => entry.kind === 'room' && entry.id === general)?.lastMessage?.body, null);
  assert.equal(await sql(`SELECT body FROM chat_messages WHERE id = ${directMessage}`), 'Privattext');
});
