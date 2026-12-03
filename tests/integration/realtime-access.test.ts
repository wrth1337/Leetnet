import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import type { ChatListEntry } from '../../src/domain/chat-list';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Live-2';

function connect(t: TestContext, origin: string, cookie: string) {
  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
  t.after(() => socket.disconnect());
  return new Promise<Socket>((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

// A round trip on the connection: everything the server emitted to it before has arrived afterwards.
const roundTrip = (socket: Socket) => socket.timeout(5_000).emitWithAck('chat:join', null);

// The reason the connection ended, or "open" if it is still up after a round trip.
async function closedBy(socket: Socket & { closeReason?: Promise<string> }) {
  const open = socket.connected ? roundTrip(socket).then(() => 'open', () => 'no answer') : new Promise<string>(() => undefined);
  return Promise.race([socket.closeReason!, open]);
}

test('Offene Verbindungen folgen Rechteentzug und Sitzungsende.', async (t) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Kim', 'Kim', 'Kurz', '${hash}'), ('Ada', 'Ada', 'Admin', '${hash}'), ('Lea', 'Lea', 'Lang', '${hash}'),
      ('Rolf', 'Rolf', 'Reset', '${hash}'), ('Dina', 'Dina', 'Deaktiv', '${hash}'), ('Paul', 'Paul', 'Passwort', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
    INSERT INTO groups (name) VALUES ('Orga'), ('Helfer'), ('Schreiber');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g
      WHERE (a.nickname = 'Kim' AND g.name IN ('Orga', 'Helfer')) OR (a.nickname = 'Lea' AND g.name = 'Schreiber')
         OR (a.nickname = 'Ada' AND g.name = 'Admin');
    INSERT INTO chat_rooms (name) VALUES ('Orga-intern'), ('Admin-intern'), ('Orga-Infos');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'read' FROM chat_rooms r, groups g WHERE r.name = 'Orga-intern' AND g.name IN ('Orga', 'Helfer');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'write' FROM chat_rooms r, groups g WHERE r.name = 'Orga-Infos' AND g.name = 'Schreiber';
  `);
  const idOf = (table: string, name: string) => sql(`SELECT id FROM ${table} WHERE ${table === 'accounts' ? 'nickname' : 'name'} = '${name}'`);
  const rooms = { orga: await idOf('chat_rooms', 'Orga-intern'), admin: await idOf('chat_rooms', 'Admin-intern'), infos: await idOf('chat_rooms', 'Orga-Infos') };

  const signIn = async (nickname: string, secret = password) => {
    const Cookie = (await login(nickname, secret)).headers.getSetCookie()[0]!.split(';')[0]!;
    const socket: Socket & { closeReason?: Promise<string> } = await connect(t, origin, Cookie);
    socket.closeReason = new Promise((resolve) => socket.once('disconnect', resolve));
    const received: string[] = [];
    socket.on('chat:message', ({ message }: { message: { body: string } }) => received.push(message.body));
    let roomsChanged = 0;
    socket.on('chat:rooms', () => roomsChanged++);
    return {
      Cookie, socket, received, roomsChanged: () => roomsChanged,
      post: (path: string, fields: Record<string, string>) => {
        const body = new FormData();
        for (const [name, value] of Object.entries(fields)) body.set(name, value);
        return request(path, { method: 'POST', headers: { Cookie, Origin: origin }, body });
      },
      send: (roomId: string, body: string) => socket.timeout(5_000)
        .emitWithAck('chat:send', { chat: { kind: 'room', id: roomId }, clientMessageId: randomUUID(), body }),
      history: async (roomId: string) => (await request(`/chat/rooms/${roomId}/messages`, { headers: { Cookie } })).status,
      list: async () => ((await (await request('/chat/list', { headers: { Cookie } })).json()) as { chats: ChatListEntry[] }).chats,
    };
  };
  const admin = await signIn('Admin', 'Admin-Test-123');
  // The admin sends; once the acknowledgement is back, the message was handed to every channel.
  const say = async (roomId: string, body: string) => assert.equal((await admin.send(roomId, body)).ok, true);
  const manage = async (path: string, fields: Record<string, string>) => {
    const response = await admin.post(path, fields);
    assert.equal(response.status, 200, await response.clone().text());
  };

  await t.test('Erst der Entzug der letzten berechtigenden Gruppe beendet Zustellung, Verlauf und Listeneintrag.', async () => {
    const kim = await signIn('Kim');
    const kimId = await idOf('accounts', 'Kim');
    await say(rooms.orga, 'vorher');

    await manage(`/admin/api/groups/${await idOf('groups', 'Orga')}`, { intent: 'remove-member', accountId: kimId });
    await say(rooms.orga, 'über Helfer');
    await roundTrip(kim.socket);
    assert.deepEqual(kim.received, ['vorher', 'über Helfer']);
    assert.equal(await kim.history(rooms.orga), 200);

    await manage(`/admin/api/groups/${await idOf('groups', 'Helfer')}`, { intent: 'remove-member', accountId: kimId });
    await say(rooms.orga, 'nach dem Entzug');
    await roundTrip(kim.socket);
    assert.deepEqual(kim.received, ['vorher', 'über Helfer']);
    assert.ok(kim.roomsChanged() >= 2, 'Kim reloads the chat list after each change');
    assert.equal(await kim.history(rooms.orga), 404);
    assert.ok(!(await kim.list()).some((entry) => entry.kind === 'room' && entry.id === rooms.orga));
    assert.equal(kim.socket.connected, true);

    // A new grant takes effect on the same connection.
    await manage(`/admin/api/groups/${await idOf('groups', 'Helfer')}`, { intent: 'add-member', accountId: kimId });
    await say(rooms.orga, 'wieder da');
    await roundTrip(kim.socket);
    assert.deepEqual(kim.received.at(-1), 'wieder da');
  });

  await t.test('Wer nur über die Admin-Gruppe Zugriff hatte, verliert ihn mit der Mitgliedschaft.', async () => {
    const ada = await signIn('Ada');
    await say(rooms.admin, 'nur für Admins');
    await roundTrip(ada.socket);
    assert.deepEqual(ada.received, ['nur für Admins']);

    await manage(`/admin/api/groups/${await idOf('groups', 'Admin')}`, { intent: 'remove-member', accountId: await idOf('accounts', 'Ada') });
    await say(rooms.admin, 'nicht mehr für Ada');
    await roundTrip(ada.socket);
    assert.deepEqual(ada.received, ['nur für Admins']);
    assert.equal(await ada.history(rooms.admin), 404);
    assert.ok(!(await ada.list()).some((entry) => entry.kind === 'room' && entry.id === rooms.admin));
  });

  await t.test('Ohne Schreibrecht bleibt das Lesen: Senden wird abgewiesen, Nachrichten kommen weiter an.', async () => {
    const lea = await signIn('Lea');
    assert.equal((await lea.send(rooms.infos, 'darf ich')).ok, true);
    const writable = (await lea.list()).find((entry) => entry.kind === 'room' && entry.id === rooms.infos);
    assert.equal(writable?.kind === 'room' && writable.access, 'write');

    await manage(`/admin/api/rooms/${rooms.infos}`, { intent: 'grant', groupId: await idOf('groups', 'Schreiber'), access: 'read' });
    assert.deepEqual(await lea.send(rooms.infos, 'jetzt nicht mehr'), { ok: false, error: 'forbidden' });
    await say(rooms.infos, 'Ankündigung');
    await roundTrip(lea.socket);
    assert.deepEqual(lea.received, ['darf ich', 'Ankündigung']);
    assert.equal(await lea.history(rooms.infos), 200);
    const readable = (await lea.list()).find((entry) => entry.kind === 'room' && entry.id === rooms.infos);
    assert.equal(readable?.kind === 'room' && readable.access, 'read');
  });

  await t.test('Passwortreset, Deaktivieren und Abmelden trennen die Verbindungen der Sitzung.', async () => {
    const rolf = [await signIn('Rolf'), await signIn('Rolf')];
    await manage(`/admin/api/participants/${await idOf('accounts', 'Rolf')}`, { intent: 'password' });
    for (const session of rolf) assert.equal(await closedBy(session.socket), 'io server disconnect');

    const dina = await signIn('Dina');
    await manage(`/admin/api/participants/${await idOf('accounts', 'Dina')}`, { intent: 'disable' });
    assert.equal(await closedBy(dina.socket), 'io server disconnect');

    const [leaving, staying] = [await signIn('Kim'), await signIn('Kim')];
    const response = await request('/logout', { method: 'POST', headers: { Cookie: leaving.Cookie, Origin: origin }, redirect: 'manual' });
    assert.ok(response.status >= 300 && response.status < 400);
    assert.equal(await closedBy(leaving.socket), 'io server disconnect');
    assert.equal(await closedBy(staying.socket), 'open');
  });

  await t.test('Die eigene Passwortänderung trennt die anderen Sitzungen, nicht die eigene.', async () => {
    const [own, other] = [await signIn('Paul'), await signIn('Paul')];
    const response = await own.post('/account/password', { currentPassword: password, newPassword: 'Neues-Passwort-9' });
    assert.equal(response.status, 200);
    assert.equal(await closedBy(other.socket), 'io server disconnect');
    assert.equal(await closedBy(own.socket), 'open');
  });
});
