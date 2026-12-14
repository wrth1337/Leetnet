import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import type { ChatListEntry } from '../../src/domain/chat-list';
import type { ChatMessage } from '../../src/domain/chat-messages';
import type { ChatPerson } from '../../src/domain/chat-targets';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Chat-1';

type History = { messages: ChatMessage[]; complete: boolean };
type Sent = { ok: true; message: ChatMessage } | { ok: false; error: string };
type Live = { chat: { kind: string; id: string }; message: ChatMessage; participantIds: string[] };

const send = (socket: Socket, accountId: string, body: string, clientMessageId: string = randomUUID()) =>
  socket.timeout(5_000).emitWithAck('chat:send', { chat: { kind: 'direct', accountId }, clientMessageId, body }) as Promise<Sent>;

// A round trip: everything published before has arrived by then.
const settle = (...sockets: Socket[]) => Promise.all(sockets.map((socket) => socket.timeout(5_000).emitWithAck('chat:join', null)));

function collect(socket: Socket) {
  const received: Live[] = [];
  socket.on('chat:message', (live: Live) => received.push(live));
  return received;
}

test('Direct conversations belong to exactly the two accounts and come into being with the first message.', async (t) => {
  const app = await startInstalledWebApp(t, 'Admin-Test-123');
  const { installation: { sql }, origin, request, login } = app;
  const hash = await hashPassword(password);
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, status) VALUES
    ('Anna', 'Anna', 'Arndt', '${hash}', 'active'), ('Ben', 'Ben', 'Berg', '${hash}', 'active'),
    ('Cleo', 'Cleo', 'Claus', '${hash}', 'active'), ('Dora', 'Dora', 'Dorn', '${hash}', 'active'),
    ('Weg', 'Willi', 'Weg', '${hash}', 'disabled')`);
  const idOf = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, ben, cleo, dora, gone] =
    await Promise.all(['Anna', 'Ben', 'Cleo', 'Dora', 'Weg'].map(idOf)) as [string, string, string, string, string];

  const cookieOf = async (nickname: string, secret = password) => {
    const response = await login(nickname, secret);
    const cookie = response.headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie, `Login of ${nickname} set no cookie`);
    return cookie;
  };
  const get = (cookie: string | null, path: string) => request(path, { headers: cookie ? { Cookie: cookie } : {} });
  const read = async <Result>(cookie: string, path: string) => {
    const response = await get(cookie, path);
    assert.equal(response.status, 200, path);
    return await response.json() as Result;
  };
  const history = (cookie: string, partner: string) => read<History>(cookie, `/chat/direct/${partner}/messages`);
  const bodies = async (cookie: string, partner: string) => (await history(cookie, partner)).messages.map((message) => message.body);
  // The partners of the listed 1:1 conversations.
  const listed = async (cookie: string) =>
    (await read<{ chats: ChatListEntry[] }>(cookie, '/chat/list')).chats
      .flatMap((entry) => entry.kind === 'direct' ? [entry.partner.nickname] : []);
  const connect = (cookie: string) => {
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => socket.disconnect());
    return new Promise<Socket>((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  };
  const count = () => sql('SELECT count(*) FROM direct_conversations');

  const cookies = {
    anna: await cookieOf('Anna'), ben: await cookieOf('Ben'), cleo: await cookieOf('Cleo'), admin: await cookieOf('Admin', 'Admin-Test-123'),
  };
  // All connected before any conversation exists.
  const sockets = {
    anna: await connect(cookies.anna), ben: await connect(cookies.ben), cleo: await connect(cookies.cleo), admin: await connect(cookies.admin),
  };
  const received = {
    anna: collect(sockets.anna), ben: collect(sockets.ben), cleo: collect(sockets.cleo), admin: collect(sockets.admin),
  };
  const settleAll = () => settle(...Object.values(sockets));

  await t.test("The person search names all active accounts except one's own, alphabetically.", async () => {
    const { people } = await read<{ people: ChatPerson[] }>(cookies.anna, '/chat/people');
    assert.deepEqual(people.map((person) => person.nickname), ['Admin', 'Ben', 'Cleo', 'Dora']);
    assert.deepEqual(people[1], { id: ben, nickname: 'Ben', firstName: 'Ben', lastName: 'Berg', initials: 'BB', isAdmin: false, seat: null });
    for (const path of ['/chat/people', '/chat/list', `/chat/direct/${ben}/messages`]) {
      assert.equal((await get(null, path)).status, 401, path);
    }
  });

  await t.test('Before the first message the conversation is empty and appears in no list.', async () => {
    assert.deepEqual(await history(cookies.anna, ben), { messages: [], complete: true });
    assert.deepEqual([await listed(cookies.anna), await listed(cookies.ben), await count()], [[], [], '0']);
  });

  await t.test('Conversations with oneself, a deactivated or unknown account are rejected.', async () => {
    for (const partner of [anna, gone, '999999', 'abc']) {
      assert.deepEqual(await send(sockets.anna, partner, 'Hallo'), { ok: false, error: 'not-found' }, partner);
      assert.equal((await get(cookies.anna, `/chat/direct/${partner}/messages`)).status, 404, partner);
    }
    assert.deepEqual(await send(sockets.anna, ben, '   '), { ok: false, error: 'invalid' });
    assert.equal(await count(), '0');
  });

  await t.test('The first message reaches both partners, but neither third parties nor admins.', async () => {
    const clientMessageId = randomUUID();
    const result = await send(sockets.anna, ben, 'Nur für Ben', clientMessageId);
    assert.ok(result.ok);
    assert.deepEqual(await send(sockets.anna, ben, 'Nur für Ben', clientMessageId), result);
    await settleAll();
    const conversation = await sql('SELECT id FROM direct_conversations');
    const live = { chat: { kind: 'direct', id: conversation }, message: result.message, participantIds: [anna, ben] };
    assert.deepEqual(received.anna, [live]);
    assert.deepEqual(received.ben, [live]);
    assert.deepEqual([received.cleo, received.admin], [[], []]);
    assert.deepEqual(await listed(cookies.anna), ['Ben']);
    assert.deepEqual(await listed(cookies.ben), ['Anna']);
    assert.deepEqual(await bodies(cookies.anna, ben), ['Nur für Ben']);
    assert.deepEqual(await bodies(cookies.ben, anna), ['Nur für Ben']);

    // A third account and an admin only ever reach their own conversations.
    for (const cookie of [cookies.cleo, cookies.admin]) {
      assert.deepEqual(await listed(cookie), []);
      assert.deepEqual(await bodies(cookie, anna), []);
      assert.deepEqual(await bodies(cookie, ben), []);
      assert.equal((await get(cookie, `/chat/direct/${anna}/messages?before=${result.message.id}`)).status, 400);
    }
    for (const socket of [sockets.cleo, sockets.admin]) {
      assert.deepEqual(await socket.timeout(5_000).emitWithAck('chat:join', { kind: 'direct', id: conversation }),
        { ok: false, error: 'not-found' });
    }
    // A send id that was used here does not create another conversation.
    assert.deepEqual(await send(sockets.anna, cleo, 'Nur für Ben', clientMessageId), { ok: false, error: 'invalid' });
    assert.equal(await count(), '1');
  });

  await t.test('Simultaneous first messages end up in the same conversation.', async () => {
    // Several pairs, so at least some inserts of one pair overlap.
    const connections = { Cleo: sockets.cleo, Dora: await connect(await cookieOf('Dora')), Anna: sockets.anna, Ben: sockets.ben };
    const ids = { Cleo: cleo, Dora: dora, Anna: anna, Ben: ben };
    const pairs = [['Cleo', 'Dora'], ['Anna', 'Cleo'], ['Anna', 'Dora'], ['Ben', 'Cleo'], ['Ben', 'Dora']] as const;
    for (const [first, second] of pairs) {
      const [one, two] = await Promise.all([
        send(connections[first], ids[second], `${first} zuerst`), send(connections[second], ids[first], `${second} zuerst`),
      ]);
      assert.ok(one.ok && two.ok, `${first}/${second}`);
      const messages = await history(await cookieOf(first), ids[second]);
      assert.deepEqual(messages.messages.map((message) => message.id).sort(), [one.message.id, two.message.id].sort());
    }
    assert.equal(await count(), String(1 + pairs.length));
  });

  await t.test('Nickname change and password reset keep the history with the account.', async () => {
    const post = (path: string, cookie: string, fields: Record<string, string>) => request(path, {
      method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams(fields),
    });
    assert.equal((await post('/account/nickname', cookies.ben, { nickname: 'Benno' })).status, 200);
    assert.equal((await listed(cookies.anna)).includes('Benno'), true);
    assert.deepEqual(await bodies(cookies.anna, ben), ['Nur für Ben']);

    const reset = await post(`/admin/api/participants/${ben}`, cookies.admin, { intent: 'password' });
    assert.equal(reset.status, 200);
    const renewed = await cookieOf('Benno', (await reset.json() as { password: string }).password);
    assert.deepEqual(await bodies(renewed, anna), ['Nur für Ben']);
    assert.equal((await listed(renewed)).includes('Anna'), true);
  });

  await t.test('With a deactivated partner the history stays readable, sending is rejected.', async () => {
    await sql(`UPDATE accounts SET status = 'disabled' WHERE id = ${ben}`);
    assert.deepEqual(await send(sockets.anna, ben, 'Noch da?'), { ok: false, error: 'forbidden' });
    assert.deepEqual(await bodies(cookies.anna, ben), ['Nur für Ben']);
  });
});
