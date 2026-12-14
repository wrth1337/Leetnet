import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('The home page gives figures to admins only and lists just the unread chats the account may read', async (t) => {
  const adminPassword = 'Admin-Test-123';
  const participantPassword = 'Participant-Test-123';
  const { installation, request, login } = await startInstalledWebApp(t, adminPassword);
  const hash = await hashPassword(participantPassword);
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash, read_baseline_at, status)
    VALUES ('Martina', 'Martina', 'Beispiel', '${hash}', CURRENT_TIMESTAMP - INTERVAL '1 hour', 'active'),
           ('Gesperrt', 'Gero', 'Beispiel', '${hash}', CURRENT_TIMESTAMP, 'disabled');
    INSERT INTO groups (name) VALUES ('Orga'), ('Küche');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Martina';
    INSERT INTO group_memberships (account_id, group_id, joined_at)
      SELECT a.id, g.id, a.read_baseline_at FROM accounts a, groups g
      WHERE a.nickname = 'Martina' AND g.name IN ('Orga', 'Küche');
    INSERT INTO chat_rooms (name) VALUES ('Orga-Raum'), ('Geheimraum');
    INSERT INTO chat_room_grants (room_id, group_id, access, granted_at)
      SELECT r.id, g.id, 'read', CURRENT_TIMESTAMP - INTERVAL '1 hour' FROM chat_rooms r, groups g WHERE r.name = 'Orga-Raum' AND g.name IN ('Orga', 'Küche');
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
      SELECT a.id, r.id, gen_random_uuid(), 'Nachricht in ' || r.name FROM accounts a, chat_rooms r
      WHERE a.nickname = 'Admin' AND r.name IN ('Orga-Raum', 'Geheimraum');
    INSERT INTO announcements (author_id, title, body) SELECT id, 'Pizza', 'Bis 19 Uhr' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO announcements (author_id, title, body, withdrawn_at)
      SELECT id, 'Vorbei', 'Alt', CURRENT_TIMESTAMP FROM accounts WHERE nickname = 'Admin';
  `);

  const home = async (nickname: string, password: string) => {
    const cookie = (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
    return async () => {
      const response = await request('/', { headers: { Cookie: cookie } });
      assert.equal(response.status, 200);
      return response.text();
    };
  };

  const participantHome = await home('Martina', participantPassword);
  const participant = await participantHome();
  assert.match(participant, /Willkommen zurück, /);
  assert.match(participant, /Kein Programm eingetragen\./);
  assert.match(participant, /Pizza/);
  assert.match(participant, /Nachricht in Orga-Raum/);
  // New for Martina, as for the bell; a chip only for a restricted one.
  assert.match(participant, /class="home-unread" role="img" aria-label="Neu"/);
  assert.doesNotMatch(participant, /aria-label="Sichtbar für"/);
  // Neither the room without a grant, nor the withdrawn announcement, nor anything of the administration.
  assert.doesNotMatch(participant, /Geheimraum|Vorbei|home-figure|Zur Verwaltung|deaktiviert|zurückgenommen/);

  // The other group still grants the room; without both it is gone.
  const leave = (group: string) => installation.sql(`DELETE FROM group_memberships
    WHERE group_id = (SELECT id FROM groups WHERE name = '${group}')`);
  await leave('Orga');
  assert.match(await participantHome(), /Nachricht in Orga-Raum/);
  await leave('Küche');
  const without = await participantHome();
  assert.doesNotMatch(without, /Orga-Raum/);
  assert.match(without, /Alles gelesen/);

  // A section that cannot be loaded says so; the others keep their content.
  await installation.sql('ALTER TABLE pages RENAME TO pages_unavailable');
  const broken = await participantHome();
  await installation.sql('ALTER TABLE pages_unavailable RENAME TO pages');
  assert.match(broken, /Die Seiten konnten nicht geladen werden\./);
  assert.doesNotMatch(broken, /Noch keine Seiten in der Navigation|Die Ankündigungen konnten nicht/);
  assert.match(broken, /Pizza/);
  assert.match(broken, /Alles gelesen/);

  await installation.sql('ALTER TABLE schedule_items RENAME TO schedule_items_unavailable');
  const withoutProgramme = await participantHome();
  await installation.sql('ALTER TABLE schedule_items_unavailable RENAME TO schedule_items');
  assert.match(withoutProgramme, /Das Programm konnte nicht geladen werden\./);
  assert.doesNotMatch(withoutProgramme, /Kein Programm eingetragen|Die Seiten konnten nicht/);
  assert.match(withoutProgramme, /Pizza/);

  const admin = await (await home('Admin', adminPassword))();
  // React puts comment nodes between the parts of a text.
  const text = admin.replaceAll('<!-- -->', '');
  assert.match(text, /aktiv · 1 deaktiviert/);
  assert.match(text, /aktiv · 1 zurückgenommen/);
  assert.match(text, /belegt · [^<]+ frei/);
  assert.match(text, /href="\/admin\/participants"><span class="home-figure-name">.*?<span class="home-figure-value">2<\/span>/);
  assert.match(text, /href="\/admin\/chat-rooms"><span class="home-figure-name">.*?<span class="home-figure-value">3<\/span>/);

  // Only the five newest published announcements.
  await installation.sql(`INSERT INTO announcements (author_id, title, body, created_at)
    SELECT a.id, 'Meldung-' || n, 'Text', CURRENT_TIMESTAMP + n * INTERVAL '1 second'
    FROM accounts a, generate_series(1, 5) AS n WHERE a.nickname = 'Admin'`);
  const newest = await participantHome();
  for (const n of [1, 2, 3, 4, 5]) assert.match(newest, new RegExp(`Meldung-${n}`));
  assert.doesNotMatch(newest, /Pizza/);
});
