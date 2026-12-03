import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Jede Chatansicht trägt im Seitentitel den Raum- bzw. Gesprächspartnernamen.', async (t) => {
  const password = 'Passwort-Titel-1';
  const { installation: { sql }, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}');
    INSERT INTO groups (name) VALUES ('Leser');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Anna' AND g.name = 'Leser';
    INSERT INTO chat_rooms (name) VALUES ('Orga-Infos');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'read' FROM chat_rooms r, groups g WHERE r.name = 'Orga-Infos' AND g.name = 'Leser';
  `);
  const idOf = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, ben] = await Promise.all(['Anna', 'Ben'].map(idOf)) as [string, string];
  const roomId = await sql(`SELECT id FROM chat_rooms WHERE name = 'Orga-Infos'`);

  const cookieOf = async (nickname: string) => {
    const response = await login(nickname, password);
    const cookie = response.headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie, `Login of ${nickname} set no cookie`);
    return { Cookie: cookie };
  };
  const annaHeaders = await cookieOf('Anna');
  const benHeaders = await cookieOf('Ben');

  // The system room is named after its room, not after the chat section.
  const general = await request('/chat', { headers: annaHeaders });
  assert.equal(general.status, 200);
  assert.match(await general.text(), /<title>Allgemein – LANtern<\/title>/);

  const room = await request(`/chat/rooms/${roomId}`, { headers: annaHeaders });
  assert.equal(room.status, 200);
  assert.match(await room.text(), /<title>Orga-Infos – LANtern<\/title>/);

  // A room without a grant is not found, and its name stays hidden.
  const hidden = await request(`/chat/rooms/${roomId}`, { headers: benHeaders });
  assert.equal(hidden.status, 404);
  assert.doesNotMatch(await hidden.text(), /Orga-Infos/);

  const direct = await request(`/chat/direct/${ben}`, { headers: annaHeaders });
  assert.equal(direct.status, 200);
  assert.match(await direct.text(), /<title>Ben – LANtern<\/title>/);

  // A conversation with oneself is not a partner view and keeps the generic title.
  const self = await request(`/chat/direct/${anna}`, { headers: annaHeaders });
  assert.match(await self.text(), /<title>Chat – LANtern<\/title>/);
});
