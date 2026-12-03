import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { entryName, type ChatListEntry } from '../../src/domain/chat-list';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Admins verwalten Chaträume; Teilnehmer und der Systemraum bleiben geschützt.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Tina', 'Tina', 'Teilnehmer', '${hash}'), ('Otto', 'Otto', 'Orga', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Otto' AND g.name = 'Orga';
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname IN ('Tina', 'Otto');
  `);
  const orga = await sql("SELECT id FROM groups WHERE name = 'Orga'");
  const participants = await sql('SELECT participant_group_id FROM installation');
  const adminGroup = await sql("SELECT id FROM groups WHERE name = 'Admin'");
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');

  const signIn = async (nickname: string, password = 'Passwort-Chat-1') => {
    const Cookie = (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
    return {
      Cookie,
      post: (path: string, fields: Record<string, string>, from = origin) => {
        const body = new FormData();
        for (const [name, value] of Object.entries(fields)) body.set(name, value);
        return request(path, { method: 'POST', headers: { Cookie, Origin: from }, body });
      },
      rooms: async () => {
        const { chats } = await (await request('/chat/list', { headers: { Cookie } })).json() as { chats: ChatListEntry[] };
        return chats.map(entryName).sort();
      },
    };
  };
  const [admin, tina, otto] = [await signIn('Admin', 'Admin-Test-123'), await signIn('Tina'), await signIn('Otto')];

  const connect = (cookie: string) => {
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => socket.disconnect());
    return new Promise<Socket>((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  };
  const [tinaSocket, ottoSocket] = [await connect(tina.Cookie), await connect(otto.Cookie)];
  const send = (socket: Socket, id: string) => socket.timeout(5_000).emitWithAck('chat:send', {
    chat: { kind: 'room', id }, clientMessageId: randomUUID(), body: 'Hallo',
  }) as Promise<{ ok: boolean; error?: string }>;
  const nextChange = (socket: Socket) => new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No chat:rooms event arrived.')), 5_000);
    socket.once('chat:rooms', () => { clearTimeout(timer); resolve(); });
  });

  const create = async (name: string) => {
    const response = await admin.post('/admin/api/rooms', { name });
    assert.equal(response.status, 201);
    return (await response.json() as { id: string }).id;
  };
  const grant = (room: string, groupId: string, access: string, as = admin) =>
    as.post(`/admin/api/rooms/${room}`, { intent: 'grant', groupId, access });

  const announced = nextChange(tinaSocket);
  const info = await create('  Orga-Infos ');
  await announced;
  const internal = await create('Orga intern');
  const granted = nextChange(tinaSocket);
  assert.equal((await grant(info, participants, 'read')).status, 200);
  await granted;
  assert.equal((await grant(info, orga, 'write')).status, 200);
  assert.equal((await grant(internal, orga, 'read')).status, 200);
  // Choosing another level replaces the grant.
  assert.equal((await grant(internal, orga, 'write')).status, 200);

  // „Orga-Infos“: everyone reads, the Orga writes. The internal room stays hidden from others.
  assert.deepEqual(await tina.rooms(), ['Allgemein', 'Orga-Infos']);
  assert.deepEqual(await otto.rooms(), ['Allgemein', 'Orga intern', 'Orga-Infos']);
  assert.deepEqual(await admin.rooms(), ['Allgemein', 'Orga intern', 'Orga-Infos']);
  // Connections that were open before join the new room when they see it.
  const join = (socket: Socket, id: string) => socket.timeout(5_000).emitWithAck('chat:join', { kind: 'room', id });
  assert.deepEqual(await join(tinaSocket, info), { ok: true });
  assert.deepEqual(await join(tinaSocket, internal), { ok: false, error: 'not-found' });
  assert.deepEqual(await join(ottoSocket, info), { ok: true });
  const delivered = new Promise((resolve) => tinaSocket.once('chat:message', resolve));
  assert.equal((await send(ottoSocket, info)).ok, true);
  await delivered;
  assert.deepEqual(await send(tinaSocket, info), { ok: false, error: 'forbidden' });
  assert.deepEqual(await send(tinaSocket, internal), { ok: false, error: 'not-found' });
  assert.equal((await send(ottoSocket, internal)).ok, true);

  // Participants, requests without a session and foreign origins change nothing.
  const state = () => sql(`
    SELECT (SELECT string_agg(name, ',' ORDER BY id) FROM chat_rooms) || '|' ||
           (SELECT string_agg(room_id || ':' || group_id || ':' || access, ',' ORDER BY room_id, group_id) FROM chat_room_grants) || '|' ||
           (SELECT count(*) FROM chat_messages)`);
  const before = await state();
  const changes: Record<string, string>[] = [
    { intent: 'rename', name: 'Gekapert' }, { intent: 'delete' }, { intent: 'grant', groupId: participants, access: 'write' },
  ];
  for (const fields of changes) {
    assert.equal((await tina.post(`/admin/api/rooms/${info}`, fields)).status, 403);
    assert.equal((await admin.post(`/admin/api/rooms/${info}`, fields, 'http://fremd.test')).status, 403);
    assert.equal((await request(`/admin/api/rooms/${info}`, { method: 'POST', headers: { Origin: origin } })).status, 401);
    // The system room is fixed even for admins.
    assert.equal((await admin.post(`/admin/api/rooms/${general}`, fields)).status, 409);
  }
  assert.equal((await tina.post('/admin/api/rooms', { name: 'Eigener Raum' })).status, 403);
  assert.equal((await request('/admin/chat-rooms', { headers: { Cookie: tina.Cookie } })).status, 403);

  assert.equal((await admin.post('/admin/api/rooms', { name: '   ' })).status, 422);
  assert.equal((await admin.post('/admin/api/rooms', { name: 'x'.repeat(81) })).status, 422);
  assert.equal((await admin.post('/admin/api/rooms', { name: 'orga-infos' })).status, 409);
  assert.equal((await admin.post(`/admin/api/rooms/${internal}`, { intent: 'rename', name: 'Allgemein' })).status, 409);
  assert.equal((await grant(info, adminGroup, 'read')).status, 409);
  assert.equal((await grant(info, orga, 'moderate')).status, 422);
  assert.equal((await grant(info, '999999', 'read')).status, 404);
  assert.equal((await grant('999999', orga, 'read')).status, 404);
  assert.equal((await admin.post('/admin/api/rooms/abc', { intent: 'delete' })).status, 404);
  assert.equal(await state(), before);

  // Renaming and withdrawing a grant.
  assert.equal((await admin.post(`/admin/api/rooms/${internal}`, { intent: 'rename', name: 'Orga-Raum' })).status, 200);
  assert.equal((await grant(info, participants, 'none')).status, 200);
  assert.deepEqual(await tina.rooms(), ['Allgemein']);
  assert.deepEqual(await otto.rooms(), ['Allgemein', 'Orga-Infos', 'Orga-Raum']);

  // Deleting removes the room with its grants, favorites and messages and reports the message count.
  assert.equal((await request(`/chat/rooms/${internal}/favorite`, { method: 'PUT', headers: { Cookie: otto.Cookie, Origin: origin } })).status, 200);
  const removed = nextChange(ottoSocket);
  const response = await admin.post(`/admin/api/rooms/${internal}`, { intent: 'delete' });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { removedMessages: 1 });
  await removed;
  for (const table of ['chat_room_grants', 'chat_favorites', 'chat_messages']) {
    assert.equal(await sql(`SELECT count(*) FROM ${table} WHERE room_id = ${internal}`), '0', table);
  }
  assert.deepEqual(await otto.rooms(), ['Allgemein', 'Orga-Infos']);
  assert.equal(await sql(`SELECT count(*) FROM chat_messages WHERE room_id = ${info}`), '1');
});
