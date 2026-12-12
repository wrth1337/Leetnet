import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Neu-1';

// The session carries the join times of the groups, so a group that was left must not keep a room readable.
test('Nach dem Austritt aus der Gruppe ist der Raum nicht mehr ungelesen und nicht mehr lesbar; eine zweite Gruppe hält das Recht.', async (t) => {
  const { installation: { sql }, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga'), ('Technik');
    INSERT INTO group_memberships (account_id, group_id, joined_at)
      SELECT a.id, g.id, CURRENT_TIMESTAMP - INTERVAL '1 hour' FROM accounts a, groups g
      WHERE (a.nickname, g.name) IN (('Anna', 'Orga'), ('Ben', 'Orga'));
    INSERT INTO chat_rooms (name) VALUES ('Intern');
    INSERT INTO chat_room_grants (room_id, group_id, access, granted_at)
      SELECT r.id, g.id, 'write', CURRENT_TIMESTAMP - INTERVAL '1 hour' FROM chat_rooms r, groups g
      WHERE r.name = 'Intern' AND g.name IN ('Orga', 'Technik');
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
      SELECT a.id, r.id, gen_random_uuid(), 'Hallo', clock_timestamp() + INTERVAL '1 second' FROM accounts a, chat_rooms r WHERE a.nickname = 'Ben' AND r.name = 'Intern';
  `);
  const room = await sql("SELECT id FROM chat_rooms WHERE name = 'Intern'");
  const Cookie = (await login('Anna', password)).headers.getSetCookie()[0]!.split(';')[0]!;
  const unreadRooms = async () => ((await (await request('/chat/unread', { headers: { Cookie } })).json()) as { chats: { kind: string; id: string }[] })
    .chats.filter((chat) => chat.kind === 'room').map((chat) => chat.id);
  const history = () => request(`/chat/rooms/${room}/messages`, { headers: { Cookie } });

  assert.deepEqual(await unreadRooms(), [room]);
  const before = await history();
  assert.equal(before.status, 200);
  assert.ok((await before.json() as { firstUnreadId?: string }).firstUnreadId);

  // A second group that grants the room keeps it, with the time of that membership.
  await sql(`INSERT INTO group_memberships (account_id, group_id, joined_at)
    SELECT a.id, g.id, CURRENT_TIMESTAMP + INTERVAL '1 hour' FROM accounts a, groups g WHERE a.nickname = 'Anna' AND g.name = 'Technik'`);
  await sql("DELETE FROM group_memberships WHERE account_id = (SELECT id FROM accounts WHERE nickname = 'Anna') AND group_id = (SELECT id FROM groups WHERE name = 'Orga')");
  // Anna reads it only since the later membership, so the earlier message is neither unread nor offered as new.
  assert.deepEqual(await unreadRooms(), []);
  const second = await history();
  assert.equal(second.status, 200);
  assert.equal('firstUnreadId' in (await second.json() as object), false);

  await sql("DELETE FROM group_memberships WHERE account_id = (SELECT id FROM accounts WHERE nickname = 'Anna') AND group_id = (SELECT id FROM groups WHERE name = 'Technik')");
  assert.deepEqual(await unreadRooms(), []);
  assert.equal((await history()).status, 404);
});
