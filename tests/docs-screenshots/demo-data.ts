// The example party "ColdOak LAN" that the screenshots of the documentation show. The party and all people are invented, and the surnames are chosen to sound like it. What users
// write stays as written in the app, so the English pictures need the same party written in English.
import type { Language } from '../../src/domain/i18n/languages';

// A Saturday afternoon. It has to lie ahead of the real clock: the database keeps its own time, and a registration
// that is open at the party would otherwise count as closed.
export const demoNow = '2030-06-15T15:40:00+02:00';

// The account whose view the participant pictures show.
export const demoParticipant = 'Jule';

// The participant of the pictures has no rights beyond those of everyone, so no organizer buttons show.
// Accounts 2 to 13 in this order; account 1 is the built-in Admin. The groups are those beside "Participants".
const people: [nickname: string, firstName: string, lastName: string, seat: string, groups: number[]][] = [
  [demoParticipant, 'Julia', 'Funkelkiesel', 'A3', [3]],
  ['Tobi', 'Tobias', 'Nebelzwirn', 'A4', [1]],
  ['Kabelsalat', 'Katharina', 'Kupferlicht', 'A1', [3]],
  ['Pixel', 'Paul', 'Wolkenschraub', 'B1', []],
  ['Nova', 'Nora', 'Sternkabel', 'B2', [2]],
  ['Byte', 'Benedikt', 'Quarzfeder', 'B3', [3]],
  ['Mimi', 'Miriam', 'Silberkeks', 'B4', [2]],
  ['Rocket', 'Robin', 'Donnerwaffel', 'C1', []],
  ['Sushi', 'Susanne', 'Glimmerfuchs', 'C2', []],
  ['Hex', 'Henrik', 'Moosfunkel', 'C3', []],
  ['Lumi', 'Luisa', 'Tannenbyte', 'C4', []],
  ['Domi', 'Dominik', 'Frostwimpel', 'C5', []],
];

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;

// One statement list, so all of it counts from the same CURRENT_TIMESTAMP. The last statement moves every
// timestamp from the real clock to the demo time.
export function demoData(language: Language): string {
  const t = (de: string, en: string) => literal(language === 'de' ? de : en);
  const ago = (interval: string) => `CURRENT_TIMESTAMP - interval '${interval}'`;
  const ahead = (interval: string) => `CURRENT_TIMESTAMP + interval '${interval}'`;

  return `
UPDATE installation SET party_name = 'ColdOak LAN';
INSERT INTO accounts (nickname, first_name, last_name, seat, password_hash)
SELECT v.nickname, v.first_name, v.last_name, v.seat, a.password_hash
FROM accounts a, (VALUES
  ${people.map(([nickname, first, last, seat], index) => `(${index}, ${literal(nickname)}, ${literal(first)}, ${literal(last)}, ${literal(seat)})`).join(',\n  ')}
) AS v(position, nickname, first_name, last_name, seat)
WHERE a.id = 1
ORDER BY v.position;
INSERT INTO group_memberships (account_id, group_id)
SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.id > 1;
INSERT INTO groups (name, color) VALUES (${t('Turnierleitung', 'Tournament crew')}, 'green'), (${t('Küche', 'Kitchen')}, 'orange'),
  (${t('Netzwerk', 'Network')}, 'blue');
INSERT INTO group_memberships (account_id, group_id)
SELECT a.id, g.id FROM (VALUES
  ${people.flatMap(([nickname, , , , groups]) => groups.map((group) => `(${literal(nickname)}, ${group})`)).join(', ')}
) AS v(nickname, position)
JOIN accounts a ON a.nickname = v.nickname
JOIN (SELECT id, row_number() OVER (ORDER BY id) AS position FROM groups
      WHERE id NOT IN (SELECT admin_group_id FROM installation UNION SELECT participant_group_id FROM installation)) g
  ON g.position = v.position;
INSERT INTO group_grants (group_id, action_key)
SELECT g.id, v.action FROM (VALUES
  (${t('Turnierleitung', 'Tournament crew')}, 'announcements.publish'), (${t('Turnierleitung', 'Tournament crew')}, 'schedule.manage'),
  (${t('Turnierleitung', 'Tournament crew')}, 'tournaments.manage'), (${t('Küche', 'Kitchen')}, 'announcements.publish'),
  (${t('Turnierleitung', 'Tournament crew')}, 'pages.publish')
) AS v(name, action) JOIN groups g ON g.name = v.name;

INSERT INTO pages (author_id, title, body, navigation_added_at) VALUES
  (1, ${t('Anreise', 'Getting here')}, ${t(
    '## Anfahrt\n\nDie Halle liegt am **Nordring 12**, fünf Minuten vom Bahnhof.\n\n- Parken hinter der Halle\n- Einlass ab Freitag 16 Uhr\n- Bitte bringt eure eigene Mehrfachsteckdose mit',
    '## Directions\n\nThe hall is at **Nordring 12**, five minutes from the station.\n\n- Parking behind the hall\n- Doors open Friday at 4 PM\n- Please bring your own power strip')}, CURRENT_TIMESTAMP);
INSERT INTO pages (author_id, title, body, parent_id)
SELECT 1, ${t('Schlafplätze', 'Where to sleep')}, ${t('Feldbetten stehen im Nebenraum.', 'Camp beds are in the side room.')}, id
FROM pages WHERE title = ${t('Anreise', 'Getting here')};
INSERT INTO pages (author_id, title, body, navigation_added_at) VALUES
  (1, ${t('Netzwerk', 'Network')}, ${t('Jeder Platz hat einen Gigabit-Port. Bitte keine eigenen Router anschließen.', 'Every seat has a gigabit port. Please do not connect your own routers.')}, CURRENT_TIMESTAMP);
INSERT INTO pages (author_id, title, body, parent_id)
SELECT 1, ${t('Spieleserver', 'Game servers')}, ${t('Die Adressen stehen hier ab Turnierbeginn.', 'Addresses are listed here once the tournaments start.')}, id
FROM pages WHERE title = ${t('Netzwerk', 'Network')};

INSERT INTO announcements (author_id, title, body, created_at) VALUES
  (1, ${t('Willkommen zur ColdOak LAN!', 'Welcome to ColdOak LAN!')}, ${t(
    'Schön, dass ihr da seid. Das Programm und alle Turniere findet ihr links in der Leiste.',
    'Great to have you here. The schedule and all tournaments are in the sidebar.')}, ${ago('22 hours')});
INSERT INTO announcements (author_id, title, body, created_at) VALUES
  (3, ${t('Turnierplan steht', 'Tournament plan is up')}, ${t(
    'Mario Kart läuft bereits, **Rocket League** startet heute um 19 Uhr. Teams bitte vorher anmelden.',
    'Mario Kart is running, **Rocket League** starts at 7 PM tonight. Please register your team before that.')}, ${ago('4 hours')});
INSERT INTO announcements (author_id, title, body, created_at) VALUES
  (6, ${t('Pizzabestellung bis 18 Uhr', 'Pizza orders until 6 PM')}, ${t(
    'Zettel liegen an der Theke. Geliefert wird gegen **19:30 Uhr**.',
    'Order sheets are at the counter. Delivery is around **7:30 PM**.')}, ${ago('25 minutes')});
INSERT INTO announcement_comments (announcement_id, author_id, body, created_at)
SELECT n.id, v.author, v.body, CURRENT_TIMESTAMP - make_interval(mins => v.age)
FROM announcements n, (VALUES
  (5, ${t('Gibt es auch eine vegane Variante?', 'Is there a vegan option?')}, 18),
  (6, ${t('Ja, zwei Sorten.', 'Yes, two kinds.')}, 15)
) AS v(author, body, age)
WHERE n.title = ${t('Pizzabestellung bis 18 Uhr', 'Pizza orders until 6 PM')}
ORDER BY v.age DESC;

INSERT INTO chat_rooms (name) VALUES (${t('Turniere', 'Tournaments')}), (${t('Essen & Trinken', 'Food & drinks')});
INSERT INTO chat_room_grants (room_id, group_id, access)
SELECT r.id, i.participant_group_id, 'write' FROM chat_rooms r, installation i WHERE NOT r.is_system;
INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
SELECT v.sender, r.id, gen_random_uuid(), v.body, CURRENT_TIMESTAMP - make_interval(mins => v.age)
FROM (VALUES
  (4, 1, ${t('Moin zusammen, der Switch in Reihe B läuft wieder.', 'Morning all, the switch in row B is back up.')}, 95),
  (5, 1, ${t('Top, danke dir!', 'Great, thank you!')}, 93),
  (3, 1, ${t('Hat jemand ein LAN-Kabel übrig? Meins hat nur noch Wackelkontakt.', 'Does anyone have a spare LAN cable? Mine keeps dropping out.')}, 52),
  (4, 1, ${t('Am Infotisch liegen noch drei.', 'There are three left at the info desk.')}, 50),
  (3, 1, ${t('Gefunden 👍', 'Got one 👍')}, 47),
  (8, 1, ${t('Wer hat Lust auf eine Runde Age of Empires nach dem Essen?', 'Anyone up for a round of Age of Empires after dinner?')}, 31),
  (10, 1, ${t('Ich! Setz mich auf die Liste.', 'Me! Put me on the list.')}, 29),
  (2, 1, ${t('Bin auch dabei, aber erst nach dem Halbfinale.', 'Count me in, but only after the semifinal.')}, 22),
  (13, 1, ${t('Der Beamer zeigt jetzt das Turnier in groß.', 'The projector is showing the tournament now.')}, 9),
  (6, 1, ${t('Erinnerung: Pizza nur noch bis 18 Uhr bestellen!', 'Reminder: pizza orders close at 6 PM!')}, 3)
) AS v(sender, room, body, age)
JOIN chat_rooms r ON r.is_system
ORDER BY v.age DESC;
INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
SELECT v.sender, r.id, gen_random_uuid(), v.body, CURRENT_TIMESTAMP - make_interval(mins => v.age)
FROM (VALUES
  (3, ${t('Turniere', 'Tournaments')}, ${t('Halbfinale Mario Kart läuft an Tisch 4.', 'Mario Kart semifinal is on at table 4.')}, 14),
  (9, ${t('Turniere', 'Tournaments')}, ${t('Uns fehlt noch eine Person für Rocket League.', 'We still need one player for Rocket League.')}, 8),
  (8, ${t('Essen & Trinken', 'Food & drinks')}, ${t('Kaffee ist frisch aufgesetzt.', 'Fresh coffee is ready.')}, 40)
) AS v(sender, room, body, age)
JOIN chat_rooms r ON r.name = v.room
ORDER BY v.age DESC;
WITH conversations AS (
  INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (2, 3), (2, 5)
  RETURNING id, second_account_id AS partner
)
INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
SELECT v.sender, c.id, gen_random_uuid(), v.body, CURRENT_TIMESTAMP - make_interval(mins => v.age)
FROM (VALUES
  (3, 3, ${t('Bist du nachher beim Rocket-League-Turnier dabei?', 'Are you in for the Rocket League tournament later?')}, 12),
  (2, 3, ${t('Klar, meld uns an!', 'Sure, sign us up!')}, 11),
  (3, 3, ${t('Mache ich. Wir brauchen noch einen Teamnamen.', 'Will do. We still need a team name.')}, 6),
  (5, 5, ${t('Ich habe dir das Netzteil an den Platz gelegt.', 'I left the power supply at your seat.')}, 2)
) AS v(partner, sender, body, age)
JOIN conversations c ON c.partner = v.partner
ORDER BY v.age DESC;

INSERT INTO file_categories (name) VALUES ('Patches & Maps'), (${t('Spiele', 'Games')}), (${t('Fotos', 'Photos')});
INSERT INTO file_category_grants (category_id, group_id, access)
SELECT c.id, i.participant_group_id, CASE WHEN c.name = ${t('Spiele', 'Games')} THEN 'download' ELSE 'upload' END
FROM file_categories c, installation i;
INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id, uploaded_at)
SELECT c.id, v.name, gen_random_uuid(), v.size, v.type, sha256(v.name::bytea), v.uploader, CURRENT_TIMESTAMP - make_interval(mins => v.age)
FROM (VALUES
  ('Patches & Maps', 'ut2004-patch-3369.zip', 214748364, 'application/zip', 4, 1500),
  ('Patches & Maps', 'cs16-mappack-coldoak.zip', 486539264, 'application/zip', 3, 310),
  ('Patches & Maps', 'aoe2-scenarios.zip', 18874368, 'application/zip', 9, 120),
  ('Patches & Maps', ${t('serverliste.txt', 'serverlist.txt')}, 1840, 'text/plain', 7, 45),
  ('Patches & Maps', ${t('hallenplan.pdf', 'floor-plan.pdf')}, 356000, 'application/pdf', 1, 1600),
  (${t('Spiele', 'Games')}, 'openttd-14.zip', 62914560, 'application/zip', 1, 2000),
  (${t('Fotos', 'Photos')}, ${t('aufbau.jpg', 'setup.jpg')}, 4200000, 'image/jpeg', 6, 1200)
) AS v(category, name, size, type, uploader, age)
JOIN file_categories c ON c.name = v.category;
INSERT INTO upload_sessions (account_id, category_id, file_name, mime_type, storage_key, source_last_modified, declared_size, received_bytes)
SELECT 2, id, ${t('replay-halbfinale.mp4', 'replay-semifinal.mp4')}, 'video/mp4', gen_random_uuid(), CURRENT_TIMESTAMP, 1610612736, 1020054732
FROM file_categories WHERE name = 'Patches & Maps';

INSERT INTO schedule_items (title, starts_at, ends_at, location, description, author_id) VALUES
  (${t('Aufbau und Einlass', 'Setup and doors open')}, ${ago('23 hours 40 minutes')}, ${ago('21 hours')}, ${t('Foyer', 'Lobby')}, '', 1),
  (${t('Frühstück', 'Breakfast')}, ${ago('6 hours 10 minutes')}, ${ago('4 hours 40 minutes')}, ${t('Küche', 'Kitchen')}, '', 1),
  (${t('Retro-Ecke', 'Retro corner')}, ${ago('40 minutes')}, ${ahead('1 hour 20 minutes')}, ${t('Nebenraum', 'Side room')},
    ${t('Bringt eure **eigenen Controller** mit.', 'Bring your **own controller**.')}, 1),
  (${t('Grillen', 'Barbecue')}, ${ahead('2 hours 20 minutes')}, ${ahead('3 hours 20 minutes')}, ${t('Hof', 'Yard')}, '', 1),
  (${t('Pizza ist da', 'Pizza arrives')}, ${ahead('3 hours 50 minutes')}, NULL, ${t('Theke', 'Counter')}, '', 1),
  (${t('Filmnacht', 'Movie night')}, ${ahead('7 hours 20 minutes')}, ${ahead('9 hours 50 minutes')}, ${t('Nebenraum', 'Side room')}, '', 1),
  (${t('Siegerehrung', 'Award ceremony')}, ${ahead('22 hours 20 minutes')}, ${ahead('23 hours')}, ${t('Halle', 'Hall')}, '', 1);

INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, location, game_mode, rules, drawn_entries, started_at, created_by)
VALUES ('Mario Kart 8', 'knockout', 8, ${ago('40 minutes')}, ${ago('1 hour')}, ${t('Halle, Tisch 4', 'Hall, table 4')}, 'Best of 3',
  ${t('Gespielt wird mit Standardeinstellungen.', 'Default settings apply.')}, 8, ${ago('35 minutes')}, 1);
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed)
SELECT 1, 'solo', v.account, v.seed FROM (VALUES (3, 1), (2, 2), (6, 3), (5, 4), (9, 5), (10, 6), (8, 7), (13, 8)) AS v(account, seed);
INSERT INTO tournament_matches (tournament_id, round, position, home_entry_id, away_entry_id, home_score, away_score, decided_by, decided_at)
SELECT 1, v.round, v.position, h.id, a.id, v.home_score, v.away_score,
  CASE WHEN v.home_score IS NOT NULL THEN 1 END, CASE WHEN v.home_score IS NOT NULL THEN CURRENT_TIMESTAMP - interval '10 minutes' END
FROM (VALUES
  (1, 0, 1, 8, 2, 0), (1, 1, 4, 5, 1, 2), (1, 2, 2, 7, 2, 1), (1, 3, 3, 6, 2, 0),
  (2, 0, 1, 5, 2, 1), (2, 1, 2, 3, NULL::int, NULL::int), (3, 0, 1, NULL, NULL, NULL)
) AS v(round, position, home, away, home_score, away_score)
LEFT JOIN tournament_entries h ON h.tournament_id = 1 AND h.seed = v.home
LEFT JOIN tournament_entries a ON a.tournament_id = 1 AND a.seed = v.away;
-- The opponent has reported the semifinal of the participant, who has to confirm it.
INSERT INTO tournament_match_reports (match_id, side, reported_by, home_score, away_score, reported_at)
SELECT id, 'away', 6, 2, 1, ${ago('4 minutes')} FROM tournament_matches WHERE tournament_id = 1 AND round = 2 AND position = 1;
INSERT INTO tournament_round_times (tournament_id, round_key, starts_at) VALUES (1, 'final', ${ahead('35 minutes')});
INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, location, entry_kind, team_size, substitutes, created_by)
VALUES ('Rocket League', 'knockout', 8, ${ahead('3 hours 20 minutes')}, ${ahead('3 hours')}, ${t('Halle, Reihe A', 'Hall, row A')}, 'team', 3, 1, 1);
INSERT INTO tournaments (title, format, scoring, attempt_limit, starts_at, registration_closes_at, location, started_at, created_by)
VALUES ('Trackmania', 'leaderboard', 'time', 3, ${ago('2 hours')}, ${ago('2 hours')}, ${t('Foyer', 'Lobby')}, ${ago('2 hours')}, 1);
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id) SELECT 3, 'solo', id FROM accounts WHERE id IN (2, 4, 7, 11);

-- Everyone has been there for weeks, so what has just been written counts as new.
UPDATE accounts SET read_baseline_at = ${ago('20 days')};
UPDATE group_memberships SET joined_at = ${ago('20 days')};
UPDATE chat_room_grants SET granted_at = ${ago('20 days')};

DO $$
DECLARE shift interval := timestamptz '${demoNow}' - CURRENT_TIMESTAMP; target record;
BEGIN
  FOR target IN
    SELECT c.table_name, string_agg(format('%I = %I + $1', c.column_name, c.column_name), ', ') AS assignments
    FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND c.data_type = 'timestamp with time zone'
      AND c.table_name <> 'flyway_schema_history'
    GROUP BY c.table_name
  LOOP
    EXECUTE format('UPDATE %I SET %s', target.table_name, target.assignments) USING shift;
  END LOOP;
END $$;
`;
}
