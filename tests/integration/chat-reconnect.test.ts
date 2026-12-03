import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import type { ChatListEntry } from '../../src/domain/chat-list';
import { mergeMessages, messageSyncLimit, type ChatMessage, type SyncPage } from '../../src/domain/chat-messages';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Abgleich-3';

// Resolves once the connection is up, or rejects with the reason the server gave.
const opened = (socket: Socket) => new Promise<void>((resolve, reject) => {
  const done = () => { socket.off('connect', done); socket.off('connect_error', failed); resolve(); };
  const failed = (error: Error) => { socket.off('connect', done); socket.off('connect_error', failed); reject(error); };
  socket.on('connect', done);
  socket.on('connect_error', failed);
  socket.connect();
});

// A round trip on the connection: everything the server emitted to it before has arrived afterwards.
const roundTrip = (socket: Socket) => socket.timeout(5_000).emitWithAck('chat:join', null);

test('Nach einem Verbindungsabbruch gleicht der Client Verlauf, Rechte und Sitzung mit dem Server ab.', async (t: TestContext) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Lea', 'Lea', 'Leser', '${hash}'), ('Ben', 'Ben', 'Schreiber', '${hash}'), ('Kai', 'Kai', 'Kurz', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Lea' AND g.name = 'Orga';
    INSERT INTO chat_rooms (name) VALUES ('Orga-intern');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'read' FROM chat_rooms r, groups g WHERE r.name = 'Orga-intern' AND g.name = 'Orga';
  `);
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const orga = await sql(`SELECT id FROM chat_rooms WHERE name = 'Orga-intern'`);

  const signIn = async (nickname: string, secret = password) => {
    const Cookie = (await login(nickname, secret)).headers.getSetCookie()[0]!.split(';')[0]!;
    const socket = io(origin, {
      transports: ['websocket'], extraHeaders: { Cookie, Origin: origin }, reconnection: false, forceNew: true, autoConnect: false,
    });
    t.after(() => socket.disconnect());
    await opened(socket);
    const live: ChatMessage[] = [];
    socket.on('chat:message', ({ message }: { message: ChatMessage }) => live.push(message));
    const read = (path: string) => request(path, { headers: { Cookie } });
    return {
      Cookie, socket, live, read,
      post: (path: string, fields: Record<string, string>) => {
        const body = new FormData();
        for (const [name, value] of Object.entries(fields)) body.set(name, value);
        return request(path, { method: 'POST', headers: { Cookie, Origin: origin }, body });
      },
      send: async (roomId: string, body: string) => {
        const reply = await socket.timeout(5_000)
          .emitWithAck('chat:send', { chat: { kind: 'room', id: roomId }, clientMessageId: randomUUID(), body }) as
          { ok: true; message: ChatMessage };
        assert.equal(reply.ok, true);
        return reply.message;
      },
      history: async (roomId: string, query = '') => read(`/chat/rooms/${roomId}/messages${query}`),
      list: async () => ((await (await read('/chat/list')).json()) as { chats: ChatListEntry[] }).chats,
    };
  };
  const admin = await signIn('Admin', 'Admin-Test-123');
  const remove = async (roomId: string, messageId: string) => {
    const response = await request(`/chat/rooms/${roomId}/messages/${messageId}`,
      { method: 'DELETE', headers: { Cookie: admin.Cookie, Origin: origin } });
    assert.ok(response.ok, String(response.status));
  };

  await t.test('Verpasste Nachrichten kommen genau einmal hinzu, gelöschte Inhalte verschwinden.', async () => {
    const lea = await signIn('Lea');
    const ben = await signIn('Ben');
    const first = await ben.send(general, 'eins');
    const second = await ben.send(general, 'zwei');
    const third = await admin.send(general, 'drei');
    const loaded = (await (await lea.history(general)).json()) as { messages: ChatMessage[] };
    assert.deepEqual(loaded.messages.map((message) => message.id), [first.id, second.id, third.id]);
    await roundTrip(lea.socket);

    lea.socket.disconnect();
    const missed = [await ben.send(general, 'vier'), await ben.send(general, 'fünf')];
    await remove(general, second.id);
    assert.equal(lea.live.length, 3, 'nothing arrives while disconnected');

    await opened(lea.socket);
    // A message sent after reconnecting arrives live and also with the sync request.
    const after = await ben.send(general, 'sechs');
    const response = await lea.history(general, `?since=${first.id}`);
    assert.equal(response.status, 200);
    const page = await response.json() as SyncPage;
    assert.equal(page.upToDate, true);
    await roundTrip(lea.socket);
    const shown = mergeMessages([...loaded.messages, ...lea.live.slice(3)], page.messages);
    assert.deepEqual(shown.map((message) => message.id), [first.id, second.id, third.id, ...missed.map((message) => message.id), after.id]);
    assert.deepEqual(shown.map((message) => message.body), ['eins', null, 'drei', 'vier', 'fünf', 'sechs']);
    assert.deepEqual(lea.live.slice(3).map((message) => message.body), ['sechs']);
  });

  await t.test('Nach dem Wiederverbinden gelten die Rechte von jetzt.', async () => {
    const lea = await signIn('Lea');
    const before = await admin.send(orga, 'vor der Trennung');
    await roundTrip(lea.socket);
    assert.deepEqual(lea.live.map((message) => message.body), ['vor der Trennung']);

    lea.socket.disconnect();
    const response = await admin.post(`/admin/api/groups/${await sql(`SELECT id FROM groups WHERE name = 'Orga'`)}`,
      { intent: 'remove-member', accountId: await sql(`SELECT id FROM accounts WHERE nickname = 'Lea'`) });
    assert.equal(response.status, 200, await response.clone().text());
    await opened(lea.socket);

    await admin.send(orga, 'nach dem Entzug');
    await admin.send(general, 'in Allgemein');
    await roundTrip(lea.socket);
    assert.deepEqual(lea.live.map((message) => message.body), ['vor der Trennung', 'in Allgemein']);
    assert.equal((await lea.history(orga, `?since=${before.id}`)).status, 404);
    assert.ok(!(await lea.list()).some((entry) => entry.kind === 'room' && entry.id === orga));
  });

  await t.test('Eine Sitzung, die während der Trennung endete, verbindet sich nicht wieder.', async () => {
    const kai = await signIn('Kai');
    kai.socket.disconnect();
    const response = await request('/logout', { method: 'POST', headers: { Cookie: kai.Cookie, Origin: origin }, redirect: 'manual' });
    assert.ok(response.status >= 300 && response.status < 400);
    await assert.rejects(opened(kai.socket), { message: 'unauthorized' });
  });

  await t.test('Der Abgleich nennt, wenn mehr fehlt, als eine Anfrage liefert, und weist falsche Anfragen ab.', async () => {
    const lea = await signIn('Lea');
    const { messages: [oldest] } = await (await lea.history(general)).json() as { messages: ChatMessage[] };
    await sql(`
      INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
        SELECT a.id, r.id, gen_random_uuid(), 'Nachricht ' || n FROM accounts a, chat_rooms r, generate_series(1, ${messageSyncLimit}) n
        WHERE a.nickname = 'Ben' AND r.is_system;
    `);
    const page = await (await lea.history(general, `?since=${oldest!.id}`)).json() as SyncPage;
    assert.equal(page.upToDate, false);
    assert.equal(page.messages.length, messageSyncLimit);
    assert.equal(page.messages[0]!.id, oldest!.id);

    assert.equal((await lea.history(general, `?since=${oldest!.id}&before=${oldest!.id}`)).status, 400);
    assert.equal((await lea.history(orga, `?since=${oldest!.id}`)).status, 404);
    const other = await admin.send(orga, 'anderer Raum');
    assert.equal((await lea.history(general, `?since=${other.id}`)).status, 400);
    assert.equal((await lea.history(general, '?since=abc')).status, 400);
  });
});
