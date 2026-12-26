import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import type { ChatMessage } from '../../src/domain/chat-messages';
import type { ChatTargetRef } from '../../src/domain/chat-targets';
import type { Notifications } from '../../src/domain/notifications';
import type { ChatUnread, ReadPosition } from '../../src/domain/unread';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Neu-1';

test('Counter, first unread message and reading per account through the HTTP entry points.', async (t) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname IN ('Anna', 'Ben') AND g.name = 'Orga';
    INSERT INTO chat_rooms (name) VALUES ('Orga-intern');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'write' FROM chat_rooms r, groups g WHERE r.name = 'Orga-intern' AND g.name = 'Orga';
  `);
  const accountId = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, ben] = [await accountId('Anna'), await accountId('Ben')];
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const internal = await sql("SELECT id FROM chat_rooms WHERE name = 'Orga-intern'");

  // Messages after the accounts were created, so they are new; clock_timestamp() keeps their order.
  const say = (room: string, sender: string, count: number, age = '0 seconds') => sql(`
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
    SELECT ${sender}, ${room}, gen_random_uuid(), 'Raum ' || n, clock_timestamp() - INTERVAL '${age}'
    FROM generate_series(1, ${count}) AS n ORDER BY n`);
  // 30 old messages from before the baseline, then 25 new ones and an own one.
  await say(general, ben, 30, '1 day');
  await say(general, ben, 25);
  await say(general, anna, 1);
  await say(internal, ben, 2);
  await sql(`
    INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (LEAST(${anna}, ${ben}), GREATEST(${anna}, ${ben}));
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
      SELECT ${ben}, c.id, gen_random_uuid(), 'Privat ' || n, clock_timestamp()
      FROM direct_conversations c, generate_series(1, 3) AS n ORDER BY n
  `);

  const signIn = async (nickname: string) => {
    const Cookie = (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
    const get = async <Body>(path: string) => {
      const response = await request(path, { headers: { Cookie } });
      assert.equal(response.status, 200, path);
      return await response.json() as Body;
    };
    return {
      Cookie,
      unread: async () => (await get<{ chats: ChatUnread[] }>('/chat/unread')).chats
        .map((chat) => `${chat.kind}:${chat.kind === 'room' ? chat.id : chat.accountId}=${chat.count}`).sort(),
      bell: async () => (await get<Notifications>('/notifications')).fresh,
      history: (address: string) => get<{ messages: ChatMessage[]; complete: boolean; firstUnreadId?: string }>(`${address}/messages`),
      // `connection`: the live connection of the reporting tab. Returns the status.
      read: async (messageId: string, connection?: unknown) => (await request('/notifications/read', {
        method: 'POST', headers: { Cookie, Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: [{ kind: 'message', messageId }], connection }),
      })).status,
    };
  };
  const [asAnna, asBen, asCleo] = [await signIn('Anna'), await signIn('Ben'), await signIn('Cleo')];

  assert.equal((await request('/chat/unread')).status, 401);
  // Each account counts what it received and may read: nothing own, nothing of the others' conversation.
  assert.deepEqual(await asAnna.unread(), [`direct:${ben}=3`, `room:${general}=25`, `room:${internal}=2`].sort());
  assert.deepEqual(await asBen.unread(), [`room:${general}=1`]);
  assert.deepEqual(await asCleo.unread(), [`room:${general}=26`]);

  // Room messages never show in the bell.
  const bell = await asAnna.bell();
  assert.deepEqual(bell.map((entry) => entry.kind), ['direct']);

  // The newest page reaches back to the first unread message, with a few read ones above it.
  const room = `/chat/rooms/${general}`;
  const opened = await asAnna.history(room);
  assert.equal(opened.messages.length, 31);
  assert.equal(opened.complete, false);
  assert.equal(opened.firstUnreadId, opened.messages[5]!.id);
  assert.equal(opened.messages[5]!.body, 'Raum 1');
  const direct = await asAnna.history(`/chat/direct/${ben}`);
  assert.equal(direct.firstUnreadId, direct.messages[0]!.id);

  const connect = async (Cookie: string) => {
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => socket.disconnect());
    const reads: { chat: ChatTargetRef; upTo: ReadPosition }[] = [];
    const signals: string[] = [];
    socket.on('chat:read', (payload) => reads.push(payload));
    socket.onAny((event) => signals.push(event));
    await once(socket as never, 'connect');
    return { socket, reads, signals };
  };
  const [reporting, other, cleos] = [await connect(asAnna.Cookie), await connect(asAnna.Cookie), await connect(asCleo.Cookie)];
  const told = () => new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('No signal arrived.')), 5_000);
    other.socket.once('chat:read', () => { clearTimeout(timeout); resolve(); });
  });
  // A signal of an earlier request would arrive before the answer to this one.
  const settled = ({ socket }: typeof reporting) => socket.timeout(5_000).emitWithAck('chat:join', {});

  // Read up to the tenth new message: the rest stays, and the account's other connections learn how far it is read.
  let next = told();
  assert.equal(await asAnna.read(opened.messages[14]!.id, reporting.socket.id), 200);
  await next;
  assert.deepEqual(other.reads[0]?.chat, { kind: 'room', id: general });
  assert.equal(other.reads[0]?.upTo.id, opened.messages[14]!.id);
  assert.equal(other.reads[0]?.upTo.createdAt, opened.messages[14]!.createdAt);
  assert.ok((await asAnna.unread()).includes(`room:${general}=15`));
  assert.equal((await asAnna.history(room)).firstUnreadId, opened.messages[15]!.id);

  // Without naming a connection every one learns of it, also for a direct conversation by its partner.
  next = told();
  assert.equal(await asAnna.read(direct.messages[0]!.id), 200);
  await next;
  assert.deepEqual(other.reads[1]?.chat, { kind: 'direct', accountId: ben });
  await settled(reporting);
  await settled(cleos);
  // The reporting tab heard only of the second one, another account of neither, and nothing else was signalled.
  assert.deepEqual(reporting.reads.map(({ chat }) => chat.kind), ['direct']);
  assert.deepEqual(cleos.reads, []);
  assert.ok(!other.signals.includes('notifications:changed'));
  for (const connection of ['', 'a b', 'x'.repeat(41), 7]) {
    assert.equal(await asAnna.read(opened.messages.at(-1)!.id, connection), 400);
  }

  next = told();
  assert.equal(await asAnna.read(opened.messages.at(-1)!.id), 200);
  await next;
  assert.deepEqual(await asAnna.unread(), [`direct:${ben}=2`, `room:${internal}=2`].sort());
  const done = await asAnna.history(room);
  assert.equal(done.firstUnreadId, undefined);
  assert.equal(done.messages.length, 20);
  // Only the direct message read above changed the bell, and nobody else's counters moved.
  assert.deepEqual(await asAnna.bell(), bell.map((entry) => ({ ...entry, count: 2 })));
  assert.deepEqual(await asCleo.unread(), [`room:${general}=26`]);

  // A revoked room takes its counter with it.
  await sql(`DELETE FROM group_memberships WHERE account_id = ${anna}
    AND group_id = (SELECT id FROM groups WHERE name = 'Orga')`);
  assert.deepEqual(await asAnna.unread(), [`direct:${ben}=2`]);
});

test('A room that becomes readable later counts only messages since the grant as unread.', async (t) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga'), ('Crew');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Anna' AND g.name = 'Crew';
    INSERT INTO chat_rooms (name) VALUES ('Orga-intern'), ('Crew-Raum');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'read' FROM chat_rooms r, groups g WHERE r.name = 'Orga-intern' AND g.name = 'Orga'`);
  const id = (table: 'accounts' | 'groups' | 'chat_rooms', column: string, value: string) =>
    sql(`SELECT id FROM ${table} WHERE ${column} = '${value}'`);
  const [anna, ben] = [await id('accounts', 'nickname', 'Anna'), await id('accounts', 'nickname', 'Ben')];
  const [orga, crew] = [await id('groups', 'name', 'Orga'), await id('groups', 'name', 'Crew')];
  // Joined through the group's membership, and through a grant to a group Anna already is in.
  const [byMembership, byGrant] = [await id('chat_rooms', 'name', 'Orga-intern'), await id('chat_rooms', 'name', 'Crew-Raum')];
  const say = (room: string, text: string, count: number) => sql(`
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
    SELECT ${ben}, ${room}, gen_random_uuid(), '${text} ' || n, clock_timestamp()
    FROM generate_series(1, ${count}) AS n ORDER BY n`);
  await say(byMembership, 'Alt', 3);
  await say(byGrant, 'Alt', 3);

  const cookie = async (nickname: string, secret: string) =>
    (await login(nickname, secret)).headers.getSetCookie()[0]!.split(';')[0]!;
  const [asAnna, asAdmin] = [await cookie('Anna', password), await cookie('Admin', 'Admin-Test-123')];
  const change = async (path: string, fields: Record<string, string>) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    const response = await request(path, { method: 'POST', headers: { Cookie: asAdmin, Origin: origin }, body });
    assert.equal(response.status, 200, `${path}: ${JSON.stringify(fields)}`);
  };
  const grant = (access: string) => change(`/admin/api/rooms/${byGrant}`, { intent: 'grant', groupId: crew, access });
  const get = async <Body>(path: string) => {
    const response = await request(path, { headers: { Cookie: asAnna } });
    assert.equal(response.status, 200, path);
    return await response.json() as Body;
  };
  const unread = async () => (await get<{ chats: ChatUnread[] }>('/chat/unread')).chats
    .map((chat) => `${chat.kind === 'room' ? chat.id : chat.accountId}=${chat.count}`).sort();
  const firstUnreadBody = async (room: string) => {
    const page = await get<{ messages: ChatMessage[]; firstUnreadId?: string }>(`/chat/rooms/${room}/messages`);
    return page.messages.find((message) => message.id === page.firstUnreadId)?.body;
  };

  await change(`/admin/api/groups/${orga}`, { intent: 'add-member', accountId: anna });
  await grant('read');
  // The history is readable, but nothing of it is new.
  assert.deepEqual(await unread(), []);
  assert.equal(await firstUnreadBody(byMembership), undefined);
  assert.equal(await firstUnreadBody(byGrant), undefined);

  await say(byMembership, 'Neu', 2);
  await say(byGrant, 'Neu', 4);
  const counted = [`${byMembership}=2`, `${byGrant}=4`].sort();
  assert.deepEqual(await unread(), counted);
  assert.equal(await firstUnreadBody(byMembership), 'Neu 1');
  assert.equal(await firstUnreadBody(byGrant), 'Neu 1');

  // Another level of the same grant keeps its time.
  await grant('write');
  assert.deepEqual(await unread(), counted);

  // Revoked and granted again, the room counts from then on.
  await grant('none');
  await grant('read');
  assert.deepEqual(await unread(), [`${byMembership}=2`]);
});
