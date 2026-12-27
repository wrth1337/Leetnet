// Sizes: LEETNET_UI_SIZES (desktop, phone, laptop, fullhd, qhd, ultrawide) and LEETNET_UI_SKINS select the pictures.
// Takes the screenshots that the ui-review agent compares with docs/design-system.md. Not part of a test suite;
// start it with `npm run ui:screenshots -- <view>...`.
//
// A view is `[admin:|participant:|visitor:]<path>[>><name>]...`. The role defaults to admin; the buttons, links,
// radio buttons, switches or options named after `>>` are clicked one after the other before the picture is taken, for dialogs, menus and
// the narrow sidebar; if that opens a file selection, a small file is chosen. Such a
// picture shows the viewport only, because overlays cover no more than that; the others show the whole page.
// `>>=import` and `>>=import-faulty` write a CSV into the account import (then `>>Vorschau`, `>>Anlegen`; creating
// adds accounts, so ask for that last), and `>>@print` shows the page as it prints.
// For toasts, `>>!announcement` publishes an announcement and `>>!message <nickname>` sends the signed-in account a
// direct message while the page is open. `>>!signed-out` ends the session while the page is open, and after
// `>>!no-answer` no change gets an answer from the server; with
// `>>!limited` other connections of the session take every live connection before the page is loaded again. `>>~<name>` hovers the button or link instead of clicking it.
//
// The data below gives every view something to show. The ids are stable because each run starts from a fresh copy:
// accounts 1 Admin, 2 Tina (the participant), 3 Max, 4 a long nickname, 5 a disabled one; groups "Turnierleitung" (green),
// "Küche" and "Netzwerk und Technik" beside the built-in ones, all three with Tina; chat rooms 1 "Allgemein" and 2 "Turniere"; pages 1 (with subpage 2, readable only by "Küche", the fourth group) and 3 (readable only by "Turnierleitung" and "Netzwerk und Technik");
// announcement 4 (for everyone) with comments and a poll without votes, 5 (with a poll that has a vote) for "Turnierleitung" and "Netzwerk und Technik", 6 withdrawn and only for "Küche"; Tina and Max share a seat, the long nickname has a long one, Admin has none; file categories 1 "Patches" (two files, participants download), 2 "Orga-Material"
// (admins only, one file) and 3 with a long name (participants upload, empty, with an unfinished upload of Tina that the upload
// panel offers to continue). Room 1 ends with file links: an available one, one Tina may not download and one
// to a deleted file. Tina's bell has a new announcement and two new conversations (one bundled, one from the long
// nickname) and the earlier announcement under "Earlier". Room 1 holds one removed message and one message that mentions Tina and Max. Both rooms have unread messages for Tina, and the last one of room 1 mentions her, which shows as an entry in her bell. Every picture
// starts from this read state, although opening a chat reads it.
// From the first view of exactly "/admin/files/downloads" or "/files/categories/1" on, three large downloads of
// patch-1.2.zip run, two of Tina (her limit) and one of the long nickname; ask for "/admin/files/downloads?empty"
// before them to see the list empty.
// "/schedule" has a past, a running and two later items, one of them on the next day. The home page shows what of
// today is not over; from the first view of "/?no-schedule" on there are none.
// From the first view of "/?features-off" on chat, files and tournaments are switched off, from "/?features-off-more"
// on announcements and pages too; "/?features-on" switches everything on again.
// Everything is in German; from the first view of "/?english" on every account and visitor reads English, until
// "/?german".
// "/tournaments" has four: 1 open with Tina, Max, the long nickname and the disabled account, 2 open and empty with a
// long title, 3 full with registration closed, 4 cancelled. 5 and 6 are team tournaments: in 5 Tina is captain of the
// complete team "Null Pointer" (with Max, Admin invited) beside an open, incomplete team with a long name; in 6 Tina has
// no team and an invitation from Max, which is also new in her bell.
// 3 has a draw that is not started yet (bracket tab: seeding and preview for the admin). 7 is running with five
// entries, byes and a match for third place: match 1 is decided, 4 (final) and 5 (third place) wait. Match 2 (Admin
// against the long nickname) is disputed, so the admin is told above the tournament. In match 3 Max reported and Tina
// has to confirm: "Your match" above the tree and a new entry in her bell.
// `>>!saved-elsewhere` in the editor of a page, announcement or tournament, on `/admin/screen`, on `/schedule` with a
// dialog open or in a tournament with the round times open, saves as someone else, so that the next save shows the
// conflict.
// `>>#<id>=<value>` fills the field with that id, e.g. `/tournaments/7/bracket?match=1>>#correct-home=1>>#correct-away=3>>Ergebnis
// korrigieren` for the dialog naming the dependent matches. From the first view of "/tournaments/7/participants?dropped-out"
// on, Max has dropped out of 7 and Tina won match 3 by walkover.
// 8 is a running round robin of five (tab "table"): two matchdays played, one result waits for Tina. 9 is a group
// stage (tabs "groups" and "bracket") with two groups of three, Lea dropped out and one match open; from the first view
// of "/tournaments/9/groups?played" on every group match is played, so the admin can start the knockout.
// 10 is a running leaderboard by time with three attempts each: Tina has one valid and one open attempt ("Your match"
// offers a third), two attempts wait for the admin.
// From the first view of "/files?many" on there are 130 files in the first category, so its list offers "show more".
// From the first view of "/announcements?many" on there are 25 older announcements, so the overview offers
// "Load more"; ask for "/announcements" before it to see the short list.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { BrowserContext } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { io, type Socket } from 'socket.io-client';
import { skins } from '../../src/domain/skins';
import { solidPng } from '../fixtures/images';
import { roundRobinSchedule } from '../../src/domain/tournament-groups';
import { interactive } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Admin-Test-123';
const importCsv = `Vorname;Nachname;Platz;Gruppen
Nina;Neumann;C1;Turnierleitung
Maximiliane;Mustermann-Oberhausen;Tisch 3/4;
Jörg;Müller;;
`;
const imports: Record<string, string> = {
  import: importCsv,
  'import-faulty': `${importCsv};Ohnevorname;;
Lara;Lang;Ein viel zu langer Platzname;Gibtsnicht
`,
};
// Visiting one of these switches exactly the named areas off, for it and every later view.
const featureViews: Record<string, string> = {
  '/?features-off': 'chat,files,tournaments',
  '/?features-off-more': 'chat,files,tournaments,announcements,pages',
  '/?features-on': '',
  // Without the programme the projector view shows the announcements for everyone.
  '/screen?announcement': 'schedule',
  // And without both, the slide with the totals.
  '/screen?figures': 'schedule,announcements,tournaments',
  // The slide of an open poll with the most and longest answers; it is waited for.
  '/screen?poll': 'schedule',
  // The slide of one running tournament, without the slides before it, see `tournamentSlides`.
  '/screen?tree': 'schedule,announcements',
  '/screen?league': 'schedule,announcements',
  '/screen?groups': 'schedule,announcements',
  '/screen?ranking': 'schedule,announcements',
  // The latest results, without the slides before it, see `tournamentSlides`.
  '/screen?results': 'schedule,announcements',
  // The chosen page as the only slide, with more text than fits.
  '/screen?page': 'schedule,announcements,tournaments',
  // A tree of 32 entries in its first round, the largest that fits one picture.
  '/screen?large-tree': 'schedule,announcements',
};
const tournamentSlides: Record<string, string> = {
  '/screen?tree': 'Trackmania', '/screen?league': 'FIFA-Liga', '/screen?groups': 'Beachvolleyball',
  '/screen?ranking': 'Riesen-Jenga', '/screen?large-tree': 'Großes Turnier',
};
const languageViews: Record<string, string> = { '/?english': 'en', '/?german': 'de' };
// The viewports of the final review (0.9-19). `LEETNET_UI_SIZES=laptop,2k` picks some by name, `LEETNET_UI_SKINS=cs16`
// limits the skins; the default is every skin at desktop and phone width.
const sizes: Record<string, { width: number; height: number }> = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
  laptop: { width: 1366, height: 768 },
  fullhd: { width: 1920, height: 1080 },
  qhd: { width: 2560, height: 1440 },
  ultrawide: { width: 3440, height: 1440 },
  uhd: { width: 3840, height: 2160 },
};
const widths = (process.env.LEETNET_UI_SIZES ?? 'desktop,phone').split(',').map((name) => {
  assert.ok(sizes[name], `Unknown size "${name}". Use ${Object.keys(sizes).join(', ')}.`);
  return sizes[name]!;
});
const reviewedSkins = skins.filter(({ id }) => !process.env.LEETNET_UI_SKINS || process.env.LEETNET_UI_SKINS.split(',').includes(id));
const nicknames = { admin: 'Admin', participant: 'Tina', visitor: null };
const folder = fileURLToPath(new URL('../../.cache/ui-review/', import.meta.url));

// The matches of one group of the accounts `members`, in the order of their seeds.
const groupMatches = (tournament: number, group: number, members: number[]) => roundRobinSchedule(members.length)
  .map(({ matchday, position, home, away }) => `
INSERT INTO tournament_matches (tournament_id, group_number, round, position, home_entry_id, away_entry_id)
  SELECT ${tournament}, ${group}, ${matchday}, ${position}, h.id, a.id FROM tournament_entries h, tournament_entries a
  WHERE h.tournament_id = ${tournament} AND h.account_id = ${members[home]}
    AND a.tournament_id = ${tournament} AND a.account_id = ${members[away]};`)
  .join('');

const seed = `
INSERT INTO accounts (nickname, first_name, last_name, password_hash, status)
SELECT v.nickname, v.first_name, v.last_name, a.password_hash, v.status
FROM accounts a, (VALUES
  (1, 'Tina', 'Tina', 'Berger', 'active'),
  (2, 'Max', 'Maximilian', 'Schulze-Hohenstein', 'active'),
  (3, 'KaeptnKartoffelbrei_9000', 'Karla', 'Kowalski', 'active'),
  (4, 'Ehemalig', 'Erik', 'Ehemals', 'disabled')
) AS v(position, nickname, first_name, last_name, status)
WHERE a.nickname = 'Admin'
ORDER BY v.position;
INSERT INTO group_memberships (account_id, group_id)
SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
-- Two accounts share a seat; the long nickname has the longest seat there can be.
UPDATE accounts SET seat = 'B12' WHERE nickname = 'Tina';
UPDATE accounts SET seat = 'b12' WHERE nickname = 'Max';
UPDATE accounts SET seat = 'Tisch 14, ganz außen' WHERE nickname = 'KaeptnKartoffelbrei_9000';
INSERT INTO groups (name, color) VALUES ('Turnierleitung', 'green');
INSERT INTO group_memberships (account_id, group_id)
SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname IN ('Tina', 'Max') AND g.name = 'Turnierleitung';
INSERT INTO groups (name, color) VALUES ('Küche', 'orange'), ('Netzwerk und Technik', 'blue');
INSERT INTO group_memberships (account_id, group_id)
SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Tina' AND g.name IN ('Küche', 'Netzwerk und Technik');

INSERT INTO pages (author_id, title, body, navigation_added_at)
VALUES (1, 'Anreise und Parken', E'## Anreise\\n\\nDie Halle liegt am **Nordring 12**.\\n\\n- Parken hinter der Halle\\n- Einlass ab 16 Uhr\\n\\n[Karte](https://example.test/karte)', CURRENT_TIMESTAMP);
INSERT INTO pages (author_id, title, body, parent_id) VALUES (1, 'Schlafplätze', 'Feldbetten stehen im Nebenraum.', 1);
INSERT INTO pages (author_id, title, body, navigation_added_at) VALUES (1, 'Turnierplan', 'Samstag ab 12 Uhr.', CURRENT_TIMESTAMP);
INSERT INTO page_readers (page_id, group_id) SELECT 3, id FROM groups WHERE name IN ('Turnierleitung', 'Netzwerk und Technik');
INSERT INTO page_readers (page_id, group_id) SELECT 2, id FROM groups WHERE name = 'Küche';
INSERT INTO announcements (author_id, title, body)
VALUES (1, 'Pizza kommt um 19 Uhr', E'Bestellungen bis **18 Uhr** an der Theke abgeben. Spielserver: \`10.0.0.5:27015\`\\n\\n\`\`\`\\nconnect 10.0.0.5:27015\\npassword lan --ein sehr langer Aufruf, der breiter ist als der Block und seitlich gescrollt werden muss\\n\`\`\`');
INSERT INTO announcement_comments (announcement_id, author_id, body)
VALUES (4, 2, 'Gibt es auch eine vegetarische?'), (4, 1, 'Ja, zwei Sorten. Karte: \`http://pizza.lan\`');

INSERT INTO chat_rooms (name) VALUES ('Turniere');
INSERT INTO chat_room_grants (room_id, group_id, access) SELECT 2, participant_group_id, 'write' FROM installation;
INSERT INTO chat_room_grants (room_id, group_id, access) SELECT 2, id, 'write' FROM groups WHERE name = 'Turnierleitung';
INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
SELECT v.sender, 1, gen_random_uuid(), v.body, CURRENT_TIMESTAMP - make_interval(mins => v.age)
FROM (VALUES
  (2, 'Hat jemand ein LAN-Kabel übrig?', 12),
  (1, 'Am Infotisch liegen noch drei, @Tina. Frag @Max nach mehr.', 10),
  (3, 'Der Server für die erste Runde läuft jetzt. Adresse steht auf der Seite „Turnierplan“, Passwort bekommt ihr bei der Turnierleitung.', 4)
) AS v(sender, body, age);
INSERT INTO chat_message_mentions (message_id, account_id, written_as)
SELECT m.id, a.id, a.nickname FROM chat_messages m, accounts a WHERE m.body LIKE 'Am Infotisch%' AND a.nickname IN ('Tina', 'Max');
INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at, removed_at)
VALUES (3, 1, gen_random_uuid(), NULL, CURRENT_TIMESTAMP - interval '3 minutes', CURRENT_TIMESTAMP);
WITH conversation AS (
  INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (1, 2) RETURNING id
)
INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body)
SELECT 2, id, gen_random_uuid(), 'Bist du nachher beim Turnier dabei?' FROM conversation;

INSERT INTO file_categories (name) VALUES ('Patches'), ('Orga-Material'), ('Spielearchive und Installationsdateien fürs Wochenende');
INSERT INTO file_category_grants (category_id, group_id, access)
SELECT v.category, i.participant_group_id, v.access FROM installation i, (VALUES (1, 'download'), (3, 'upload')) AS v(category, access);
INSERT INTO file_category_grants (category_id, group_id, access) SELECT 1, id, 'upload' FROM groups WHERE name = 'Netzwerk und Technik';
INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
VALUES (1, 'patch-1.2.zip', gen_random_uuid(), 19812345678, 'application/zip', sha256('a'), 1),
       (1, 'karte.png', gen_random_uuid(), 482000, 'image/png', sha256('b'), 2);
INSERT INTO upload_sessions (account_id, category_id, file_name, mime_type, storage_key, source_last_modified, declared_size, received_bytes)
VALUES (2, 3, 'turnier-mods-komplett.zip', 'application/zip', gen_random_uuid(), CURRENT_TIMESTAMP, 19812345678, 7340032000),
       (4, 3, 'Aufzeichnung_Finale_Samstagabend_in_voller_Laenge_unbearbeitet.mkv', 'video/x-matroska', gen_random_uuid(), CURRENT_TIMESTAMP, 4200000000, 0);
INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, location, game_mode, rules, cancelled_at, created_by) VALUES
  ('Mario Kart 8', 'knockout', 8, CURRENT_TIMESTAMP + interval '1 day', CURRENT_TIMESTAMP + interval '20 hours', 'Großer Saal, Tisch 4', 'Best of 3',
    E'Gespielt wird mit **Standardeinstellungen**.\\n\\n- Bringt eigene Controller mit.\\n- Wer 5 Minuten zu spät kommt, scheidet aus.', NULL, 1),
  ('Das große Nachtturnier der Retro-Spiele mit einem sehr langen Namen', 'knockout', 64, CURRENT_TIMESTAMP + interval '2 days', CURRENT_TIMESTAMP + interval '2 days', NULL, NULL, '', NULL, 1),
  ('Tischkicker', 'knockout', 4, CURRENT_TIMESTAMP + interval '3 hours', CURRENT_TIMESTAMP - interval '1 hour', 'Foyer', NULL, '', NULL, 1),
  ('Armdrücken', 'knockout', 16, CURRENT_TIMESTAMP + interval '5 hours', CURRENT_TIMESTAMP + interval '5 hours', NULL, NULL, '', CURRENT_TIMESTAMP, 1);
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id)
  SELECT 1, 'solo', id FROM accounts WHERE id IN (2, 3, 4, 5);
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id)
  SELECT 3, 'solo', id FROM accounts WHERE id IN (1, 3, 4, 5);
INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, entry_kind, team_size, substitutes, created_by) VALUES
  ('CS2 2 gegen 2', 'knockout', 8, CURRENT_TIMESTAMP + interval '1 day', CURRENT_TIMESTAMP + interval '20 hours', 'team', 2, 2, 1),
  ('Rocket League', 'knockout', 8, CURRENT_TIMESTAMP + interval '2 days', CURRENT_TIMESTAMP + interval '2 days', 'team', 3, 0, 1);
-- A new team and its captain go in with one statement, as the captain has to be a member at its end.
WITH team AS (
  INSERT INTO tournament_teams (tournament_id, name, open, captain_id) VALUES (5, 'Null Pointer', false, 2) RETURNING id
)
INSERT INTO tournament_team_members (team_id, tournament_id, account_id) SELECT id, 5, v.account FROM team, (VALUES (2), (3)) AS v(account);
WITH team AS (
  INSERT INTO tournament_teams (tournament_id, name, open, captain_id) VALUES (5, 'Kompilierfehler am Freitag', true, 4) RETURNING id
)
INSERT INTO tournament_team_members (team_id, tournament_id, account_id) SELECT id, 5, 4 FROM team;
WITH team AS (
  INSERT INTO tournament_teams (tournament_id, name, open, captain_id) VALUES (6, 'Boost Brigade', false, 3) RETURNING id
)
INSERT INTO tournament_team_members (team_id, tournament_id, account_id) SELECT id, 6, 3 FROM team;
INSERT INTO tournament_entries (tournament_id, entry_kind, team_id) VALUES (5, 'team', 1);
INSERT INTO tournament_team_invitations (team_id, tournament_id, account_id, invited_by) VALUES (1, 5, 1, 2), (3, 6, 2, 3);
UPDATE tournament_entries SET seed = account_id - (CASE account_id WHEN 1 THEN 0 ELSE 1 END) WHERE tournament_id = 3;
UPDATE tournaments SET drawn_entries = 4 WHERE id = 3;
INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, location, third_place, drawn_entries, started_at, created_by) VALUES
  ('Trackmania', 'knockout', 8, CURRENT_TIMESTAMP - interval '1 hour', CURRENT_TIMESTAMP - interval '2 hours', 'Großer Saal', true, 5, CURRENT_TIMESTAMP - interval '1 hour', 1);
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed) SELECT 7, 'solo', id, id FROM accounts WHERE id BETWEEN 1 AND 5;
INSERT INTO tournament_matches (tournament_id, round, position, third_place, home_entry_id, away_entry_id)
SELECT 7, v.round, v.position, v.third,
  (SELECT id FROM tournament_entries WHERE tournament_id = 7 AND seed = v.home),
  (SELECT id FROM tournament_entries WHERE tournament_id = 7 AND seed = v.away)
FROM (VALUES (1, 1, false, 4, 5), (2, 0, false, 1, 4), (2, 1, false, 2, 3), (3, 0, false, NULL::int, NULL::int), (3, 0, true, NULL, NULL))
  AS v(round, position, third, home, away);
UPDATE tournament_matches SET home_score = 2, away_score = 1, decided_by = 1, decided_at = CURRENT_TIMESTAMP - interval '20 minutes'
WHERE tournament_id = 7 AND round = 1;
INSERT INTO tournament_match_reports (match_id, side, reported_by, home_score, away_score, reported_at, disputed_by, disputed_at, dispute_reason)
SELECT id, 'away', 4, 0, 2, CURRENT_TIMESTAMP - interval '10 minutes', 1, CURRENT_TIMESTAMP - interval '5 minutes',
  'Die zweite Runde zählt nicht, mein Controller war leer.'
FROM tournament_matches WHERE tournament_id = 7 AND round = 2 AND position = 0;
INSERT INTO tournament_match_reports (match_id, side, reported_by, home_score, away_score, reported_at)
SELECT id, 'away', 3, 1, 2, CURRENT_TIMESTAMP - interval '2 minutes'
FROM tournament_matches WHERE tournament_id = 7 AND round = 2 AND position = 1;
INSERT INTO tournament_round_times (tournament_id, round_key, starts_at) VALUES
  (7, 'semifinal', CURRENT_TIMESTAMP + interval '30 minutes'), (7, 'final', CURRENT_TIMESTAMP + interval '2 hours');

INSERT INTO accounts (nickname, first_name, last_name, password_hash)
  SELECT 'Lea', 'Lea', 'Lindner', password_hash FROM accounts WHERE id = 1;
INSERT INTO tournaments (title, format, max_participants, group_count, advancing, starts_at, registration_closes_at, third_place, drawn_entries, started_at, created_by) VALUES
  ('FIFA-Liga', 'round_robin', 8, NULL, NULL, CURRENT_TIMESTAMP - interval '1 hour', CURRENT_TIMESTAMP - interval '2 hours', false, 5, CURRENT_TIMESTAMP - interval '1 hour', 1),
  ('Beachvolleyball', 'groups', 8, 2, 2, CURRENT_TIMESTAMP - interval '1 hour', CURRENT_TIMESTAMP - interval '2 hours', true, 6, CURRENT_TIMESTAMP - interval '1 hour', 1);
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed, group_number) SELECT 8, 'solo', id, id, 1 FROM accounts WHERE id BETWEEN 1 AND 5;
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed, group_number)
  SELECT 9, 'solo', id, id, CASE WHEN id IN (1, 4, 5) THEN 1 ELSE 2 END FROM accounts WHERE id BETWEEN 1 AND 6;
${groupMatches(8, 1, [1, 2, 3, 4, 5])}
${groupMatches(9, 1, [1, 4, 5])}
${groupMatches(9, 2, [2, 3, 6])}
-- In the league the first two matchdays are played, with one draw; Tina's next match is reported by her opponent.
UPDATE tournament_matches SET home_score = 3, away_score = 1, decided_by = 1, decided_at = CURRENT_TIMESTAMP - interval '30 minutes'
  WHERE tournament_id = 8 AND round <= 2;
UPDATE tournament_matches SET away_score = 3
  WHERE id = (SELECT min(id) FROM tournament_matches WHERE tournament_id = 8);
INSERT INTO tournament_match_reports (match_id, side, reported_by, home_score, away_score, reported_at)
  SELECT m.id, CASE WHEN h.account_id = 2 THEN 'away' ELSE 'home' END,
    CASE WHEN h.account_id = 2 THEN a.account_id ELSE h.account_id END, 2, 4, CURRENT_TIMESTAMP - interval '2 minutes'
  FROM tournament_matches m JOIN tournament_entries h ON h.id = m.home_entry_id JOIN tournament_entries a ON a.id = m.away_entry_id
  WHERE m.tournament_id = 8 AND m.decided_at IS NULL AND 2 IN (h.account_id, a.account_id)
  ORDER BY m.round LIMIT 1;
INSERT INTO tournament_round_times (tournament_id, round_key, starts_at) VALUES
  (8, 'matchday_3', CURRENT_TIMESTAMP + interval '20 minutes'), (9, 'matchday_2', CURRENT_TIMESTAMP + interval '40 minutes'),
  (9, 'semifinal', CURRENT_TIMESTAMP + interval '3 hours');
-- In the group stage Lea has dropped out and group A is played; one match of group B is open.
UPDATE tournament_entries SET withdrawn_by = 1, withdrawn_at = CURRENT_TIMESTAMP WHERE tournament_id = 9 AND account_id = 6;
UPDATE tournament_matches m SET walkover = CASE WHEN h.account_id = 6 THEN 'away' ELSE 'home' END, decided_by = 1, decided_at = CURRENT_TIMESTAMP
  FROM tournament_entries h, tournament_entries a
  WHERE h.id = m.home_entry_id AND a.id = m.away_entry_id AND m.tournament_id = 9 AND 6 IN (h.account_id, a.account_id);
UPDATE tournament_matches SET home_score = 21, away_score = 15, decided_by = 1, decided_at = CURRENT_TIMESTAMP - interval '15 minutes'
  WHERE tournament_id = 9 AND group_number = 1;

INSERT INTO tournaments (title, format, scoring, attempt_limit, max_participants, starts_at, registration_closes_at, location, started_at, created_by) VALUES
  ('Riesen-Jenga', 'leaderboard', 'time', 3, NULL, CURRENT_TIMESTAMP - interval '1 hour', CURRENT_TIMESTAMP - interval '1 hour', 'Foyer', CURRENT_TIMESTAMP - interval '50 minutes', 1);
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id) SELECT 10, 'solo', id FROM accounts WHERE id IN (1, 2, 3, 4, 6);
INSERT INTO tournament_attempts (tournament_id, entry_id, value, reported_by, reported_at, status, decided_by, decided_at)
  SELECT 10, e.id, v.value, v.account, CURRENT_TIMESTAMP - v.age * interval '1 minute', v.status,
    CASE WHEN v.status <> 'open' THEN 1 END, CASE WHEN v.status <> 'open' THEN CURRENT_TIMESTAMP END
  FROM (VALUES (2, 6530, 40, 'accepted'), (3, 5875, 30, 'accepted'), (4, 12010, 25, 'accepted'), (3, 3000, 20, 'rejected'),
    (2, 5990, 5, 'open'), (4, 11000, 2, 'open')) AS v(account, value, age, status)
  JOIN tournament_entries e ON e.tournament_id = 10 AND e.account_id = v.account;

INSERT INTO schedule_items (title, starts_at, ends_at, location, description, author_id) VALUES
  ('Aufbau und Einlass', CURRENT_TIMESTAMP - interval '5 hours', CURRENT_TIMESTAMP - interval '3 hours', 'Foyer', '', 1),
  ('CS2-Turnier: Gruppenphase', CURRENT_TIMESTAMP - interval '30 minutes', CURRENT_TIMESTAMP + interval '2 hours', 'Halle, Reihe A bis C', 'Teams melden sich **15 Minuten** vorher bei der Turnierleitung.', 1),
  ('Pizzabestellung', CURRENT_TIMESTAMP + interval '3 hours', NULL, NULL, '', 1),
  ('Frühstück für alle, die durchgemacht haben oder gerade erst wieder aufgestanden sind', CURRENT_TIMESTAMP + interval '1 day', CURRENT_TIMESTAMP + interval '1 day 2 hours', 'Küche im Erdgeschoss, hinter dem Getränkelager', '- Brötchen\n- Kaffee', 1);
`;

// Runs after the seed, so this content is younger than the accounts and counts as new for them.
const notifications = `
INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (2, 3), (2, 4);
INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
SELECT v.sender, c.id, gen_random_uuid(), v.body, clock_timestamp()
FROM (VALUES
  (1, 4, 'Ich habe die Kabel an den Infotisch gelegt, hole sie dir dort ab, wenn du Zeit hast.'),
  (2, 3, 'Bist du wach?'),
  (3, 3, 'Wir starten gleich.'),
  (4, 3, 'Kommst du zur zweiten Runde?')
) AS v(position, sender, body)
JOIN direct_conversations c ON c.first_account_id = 2 AND c.second_account_id = v.sender
ORDER BY v.position;
INSERT INTO announcements (author_id, title, body, created_at)
VALUES (1, 'Siegerehrung am Sonntag um 14 Uhr', 'Alle Turnierteams treffen sich in der Halle.', clock_timestamp());
INSERT INTO announcement_audience (announcement_id, group_id)
SELECT currval('content_ids'), id FROM groups WHERE name IN ('Turnierleitung', 'Netzwerk und Technik');
WITH helpers AS (
  INSERT INTO announcements (author_id, title, body, created_at, withdrawn_at)
  VALUES (1, 'Helferessen am Freitag', 'Um 19 Uhr hinter der Theke.', clock_timestamp() - interval '1 day', clock_timestamp())
  RETURNING id
)
INSERT INTO announcement_audience (announcement_id, group_id) SELECT helpers.id, g.id FROM helpers, groups g WHERE g.name = 'Küche';
INSERT INTO announcement_polls (announcement_id, question, multiple_choice) VALUES (4, 'Welche Pizza bestellen wir?', true), (5, 'Wann beginnt das Finale?', false);
INSERT INTO announcement_poll_options (announcement_id, position, label)
VALUES (4, 0, 'Margherita'), (4, 1, 'Salami'), (4, 2, 'Vegetarisch'), (5, 0, 'Um 18 Uhr'), (5, 1, 'Um 20 Uhr');
INSERT INTO announcement_poll_votes (announcement_id, option_id, account_id) SELECT 5, id, 2 FROM announcement_poll_options WHERE announcement_id = 5 AND position = 0;
INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
SELECT v.sender, v.room, gen_random_uuid(), v.body, clock_timestamp()
FROM (VALUES
  (1, 3, 1, 'Die zweite Runde beginnt in zehn Minuten.'),
  (2, 1, 1, 'Bitte alle auf den Turnierserver wechseln.'),
  (3, 3, 2, 'Gruppe B spielt zuerst.'),
  (4, 1, 2, 'Ergebnisse bitte an die Turnierleitung.'),
  (5, 3, 1, '@Tina, kannst du die Ergebnisse von Gruppe B eintragen?')
) AS v(position, sender, room, body) ORDER BY v.position;
INSERT INTO chat_message_mentions (message_id, account_id, written_as)
SELECT id, 2, 'Tina' FROM chat_messages WHERE room_id = 1 AND body LIKE '@Tina,%';
`;

function parse(view: string) {
  const [, role = 'admin', path, click] = view.match(/^(?:(admin|participant|visitor):)?(\/.*?)(?:>>(.+))?$/) ?? [];
  assert.ok(path, `Not a view: "${view}". Use [admin:|participant:|visitor:]/path[>>button name].`);
  return { view, role: role as keyof typeof nicknames, path, click };
}

test('screenshots for the UI review', async (t) => {
  const views = (JSON.parse(process.env.LEETNET_UI_VIEWS ?? '[]') as string[]).map(parse);
  assert.ok(views.length, 'No views given.');
  const { origin, installation, filesDir } = await startInstalledWebApp(t, password, { env: { LEETNET_COMPONENT_GALLERY: '1' } });
  await installation.sql(seed);
  await installation.sql(notifications);
  // Only now the address of the app is known, which a file link has to name.
  await installation.sql(`
    INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
    VALUES (2, 'sitzplan.pdf', gen_random_uuid(), 120000, 'application/pdf', sha256('c'), 1);
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
    SELECT 3, 1, gen_random_uuid(), v.body FROM (VALUES
      (1, '${origin}/files/1'),
      (2, 'Der Sitzplan: ${origin}/files/3'),
      (3, '${origin}/files/999')
    ) AS v(position, body) ORDER BY v.position;
    INSERT INTO admin_events (created_at, actor_id, actor_name, action, target_kind, target_id, target_name, summary)
    SELECT CURRENT_TIMESTAMP - make_interval(mins => v.ago), v.actor, a.nickname, v.action, v.kind, v.target, v.name, v.summary
    FROM (VALUES
      (60, 1, 'group.created', 'group', 1, 'Teilnehmer', 'Created group "Teilnehmer" (#1)'),
      (45, NULL::int, 'backup.created', 'backup', NULL::int, 'leetnet-auto.tar', 'Created the backup "leetnet-2026-12-27-1300-auto.tar"'),
      (30, 1, 'account.password-reset', 'account', 2, 'Tina', 'Reset the password of account "Tina" (#2)'),
      (20, 1, 'room.deleted', 'room', 999, 'Alt', 'Deleted room "Turniere vom letzten Jahr mit sehr langem Namen" (#999) with 1240 messages'),
      (10, 1, 'setting.party-name-changed', 'setting', NULL, NULL, 'Changed the party name from "Leetnet" to "ColdOak LAN"')
    ) AS v(ago, actor, action, kind, target, name, summary)
    LEFT JOIN accounts a ON a.id = v.actor ORDER BY v.ago DESC;
  `);
  // The picture needs content for its preview; downloads check that the size matches the catalog.
  const picture = Buffer.alloc(482_000);
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64').copy(picture);
  writeFileSync(join(filesDir, 'content', await installation.sql("SELECT storage_key FROM files WHERE name = 'karte.png'")), picture);
  const browser = await launchChromium();
  t.after(() => browser.close());

  const sessions = new Map<string, BrowserContext>();
  async function signIn(context: BrowserContext, role: keyof typeof nicknames) {
    const nickname = nicknames[role];
    if (!nickname) return;
    const response = await context.request.post(`${origin}/login`, {
      headers: { Origin: origin }, form: { nickname, password }, maxRedirects: 0,
    });
    assert.equal(response.status(), 303, `Sign-in as ${nickname} failed.`);
  }
  let signedOut = false;
  const holders: Socket[] = [];
  t.after(() => { for (const holder of holders) holder.disconnect(); });
  async function contextFor(role: keyof typeof nicknames) {
    let context = sessions.get(role);
    if (context) return context;
    context = await browser.newContext({ reducedMotion: 'reduce' });
    // tsx keeps function names with a helper that the browser does not know.
    await context.addInitScript('globalThis.__name = (value) => value;');
    await signIn(context, role);
    sessions.set(role, context);
    return context;
  }

  // Large downloads that are read all the time, so they stay under way while the pictures are taken.
  let downloading = false;
  const stopDownloads = new AbortController();
  t.after(() => stopDownloads.abort());
  async function startDownloads() {
    if (downloading) return;
    downloading = true;
    const key = await installation.sql("SELECT storage_key FROM files WHERE name = 'patch-1.2.zip'");
    writeFileSync(join(filesDir, 'content', key), '');
    // A sparse file: it has the size of the catalog entry without occupying the disk.
    truncateSync(join(filesDir, 'content', key), 19_812_345_678);
    for (const nickname of ['Tina', 'Tina', 'KaeptnKartoffelbrei_9000']) {
      const login = await fetch(`${origin}/login`, {
        method: 'POST', redirect: 'manual', headers: { Origin: origin }, body: new URLSearchParams({ nickname, password }),
      });
      const response = await fetch(`${origin}/files/1`, {
        headers: { Cookie: login.headers.getSetCookie()[0]!.split(';')[0]! }, signal: stopDownloads.signal,
      });
      assert.equal(response.status, 200, 'The download did not start.');
      void response.body!.pipeTo(new WritableStream()).catch(() => undefined);
    }
  }

  let older = false;
  async function addOlderAnnouncements() {
    if (older) return;
    older = true;
    await installation.sql(`INSERT INTO announcements (author_id, title, body, created_at)
      SELECT 1, 'Hinweis ' || n, 'Bitte die Fluchtwege freihalten und Taschen unter die Tische stellen.',
             CURRENT_TIMESTAMP - make_interval(days => 1, hours => n)
      FROM generate_series(1, 25) AS n`);
  }

  // 130 files in the first category, so the list offers "show more".
  let manyFiles = false;
  async function addManyFiles() {
    if (manyFiles) return;
    manyFiles = true;
    await installation.sql(`INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id, uploaded_at)
      SELECT 1, 'datei-' || lpad(n::text, 3, '0') || '.zip', gen_random_uuid(), 2048 * n, 'application/zip', sha256(n::text::bytea), 1,
             CURRENT_TIMESTAMP - make_interval(mins => n)
      FROM generate_series(1, 130) AS n`);
  }

  // Something arriving for `role` while its page is open.
  async function arrive(what: string, role: keyof typeof nicknames) {
    if (what === 'announcement') {
      const response = await (await contextFor('admin')).request.post(`${origin}/announcements/create`, {
        headers: { Origin: origin }, form: { title: 'Pizzabestellung schließt um 18 Uhr', body: 'Zettel liegen an der Theke.' },
      });
      assert.equal(response.status(), 200, 'Publishing failed.');
      return;
    }
    const sender = what.replace(/^message /, '');
    const context = await browser.newContext();
    const login = await context.request.post(`${origin}/login`, {
      headers: { Origin: origin }, form: { nickname: sender, password }, maxRedirects: 0,
    });
    assert.equal(login.status(), 303, `Sign-in as ${sender} failed.`);
    const cookie = (await context.cookies()).map(({ name, value }) => `${name}=${value}`).join('; ');
    await context.close();
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, forceNew: true });
    await once(socket as never, 'connect');
    const accountId = await installation.sql(`SELECT id FROM accounts WHERE nickname = '${nicknames[role]}'`);
    const answer = await socket.timeout(5_000).emitWithAck('chat:send', {
      chat: { kind: 'direct', accountId }, clientMessageId: randomUUID(),
      body: 'Kommst du gleich rüber? Wir brauchen noch jemanden für die zweite Runde.',
    });
    socket.disconnect();
    assert.equal(answer.ok, true, 'Sending failed.');
  }

  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const rows: string[] = [];
  let language = 'de';
  for (const [index, { view, role, path, click }] of views.entries()) {
    const context = await contextFor(role);
    if (languageViews[path]) {
      language = languageViews[path];
      await installation.sql(`UPDATE accounts SET language = '${language}'`);
    }
    await context.addCookies([{ name: 'leetnet-language', value: language, url: origin }]);
    if (path === '/admin/files/downloads' || path === '/files/categories/1') await startDownloads();
    if (path === '/announcements?many') await addOlderAnnouncements();
    if (path.startsWith('/files?many')) await addManyFiles();
    if (path === '/?no-schedule') await installation.sql('DELETE FROM schedule_items');
    const switchedOff = featureViews[path];
    if (switchedOff !== undefined) await installation.sql(`UPDATE installation SET disabled_features = '{${switchedOff}}'`);
    if (path === '/screen?poll') {
      await installation.sql(`UPDATE announcement_polls SET ends_at = CURRENT_TIMESTAMP + interval '1 day',
          question = 'Welche Pizza bestellen wir heute Abend für alle, die noch bis zur Siegerehrung durchhalten und vorher etwas Warmes essen wollen, bevor die letzte Runde im Foyer beginnt und der Lieferdienst schließt?'
        WHERE announcement_id = 4;
        DELETE FROM announcement_poll_options WHERE announcement_id = 4;
        INSERT INTO announcement_poll_options (announcement_id, position, label)
        SELECT 4, n, 'Antwort ' || (n + 1) || ': Margherita mit extra Käse, Basilikum und Knoblauchöl vom Lieferdienst am Markt'
        FROM generate_series(0, 7) AS n`);
    }
    if (path.startsWith('/pages/7?images') && await installation.sql("SELECT count(*) FROM pages WHERE title = 'Hallenplan'") === '0') {
      const { request } = await contextFor('admin');
      const ids: string[] = [];
      for (const [name, width, height] of [['halle.png', 1400, 700], ['regal.png', 600, 800]] as const) {
        const response = await request.post(`${origin}/pages/images`, {
          headers: { Origin: origin }, multipart: { image: { name, mimeType: 'image/png', buffer: solidPng(40, 90, 200, width, height) } },
        });
        assert.equal(response.status(), 201, 'Uploading failed.');
        ids.push((await response.json() as { id: string }).id);
      }
      const created = await request.post(`${origin}/pages`, {
        headers: { Origin: origin },
        form: {
          title: 'Hallenplan', body: `So ist die Halle aufgebaut.\n\n![Halle](image:${ids[0]} "Die Halle von oben")\n\n`
            + `![Regal](image:${ids[1]} "Das Kabelregal"){small}\n\n![Parkplatz](image:999)`,
        },
      });
      assert.equal(created.ok(), true, 'Creating the page failed.');
    }
    if (path === '/screen?page') {
      await installation.sql(`
        INSERT INTO pages (author_id, title, body) VALUES (1, 'WLAN und Netzwerk',
          E'## Zugang\nNetz: **ColdOak**, Passwort: \\u0060zockerei2026\\u0060, siehe [Hallenplan](/schedule).\n\n- Kabel haben Vorrang\n- Keine eigenen Router\n\n\u0060\u0060\u0060\nip: automatisch (DHCP)\n\u0060\u0060\u0060\n\n' || repeat(E'Fragen beantwortet die Orga am Eingang der Halle.\n\n', 12));
        INSERT INTO screen_pages (page_id) SELECT max(id) FROM pages;
        UPDATE installation SET screen_hidden_parts = '{figures,results,polls}';`);
      // A picture at the top of the text, as a floor plan would stand there.
      const upload = await (await contextFor('admin')).request.post(`${origin}/pages/images?page=${await installation.sql('SELECT max(id) FROM pages')}`, {
        headers: { Origin: origin }, multipart: { image: { name: 'netz.png', mimeType: 'image/png', buffer: solidPng(40, 90, 200, 900, 500) } },
      });
      assert.equal(upload.status(), 201, 'Uploading failed.');
      await installation.sql(`UPDATE pages SET body = E'![Netzplan](image:${(await upload.json() as { id: string }).id}){medium}\\n\\n' || body
        WHERE id = (SELECT max(id) FROM pages)`);
    }
    if (path === '/screen?large-tree') {
      await installation.sql(`
        INSERT INTO accounts (nickname, first_name, last_name, password_hash)
          SELECT 'Spieler mit langem Namen ' || n, 'S', 'Turniergast', (SELECT password_hash FROM accounts WHERE id = 1)
          FROM generate_series(1, 32) AS n;
        INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, drawn_entries, started_at, created_by)
          VALUES ('Großes Turnier', 'knockout', 32, CURRENT_TIMESTAMP - interval '3 hours', CURRENT_TIMESTAMP - interval '4 hours', 32, CURRENT_TIMESTAMP, 1);
        INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed)
          SELECT t.id, 'solo', a.id, row_number() OVER (ORDER BY a.id) FROM tournaments t, accounts a
          WHERE t.title = 'Großes Turnier' AND a.last_name = 'Turniergast';
        INSERT INTO tournament_matches (tournament_id, round, position, home_entry_id, away_entry_id)
          SELECT t.id, 1, n, h.id, a.id FROM tournaments t, generate_series(0, 15) AS n, tournament_entries h, tournament_entries a
          WHERE t.title = 'Großes Turnier' AND h.tournament_id = t.id AND a.tournament_id = t.id
            AND h.seed = 2 * n + 1 AND a.seed = 2 * n + 2;`);
    }
    if (path === '/tournaments/9/groups?played') {
      await installation.sql(`
        UPDATE tournament_matches SET home_score = 21, away_score = 19, decided_by = 1, decided_at = CURRENT_TIMESTAMP
          WHERE tournament_id = 9 AND decided_at IS NULL;`);
    }
    if (path === '/tournaments/7/participants?dropped-out') {
      await installation.sql(`
        UPDATE tournament_entries SET withdrawn_by = 1, withdrawn_at = CURRENT_TIMESTAMP WHERE tournament_id = 7 AND seed = 3;
        DELETE FROM tournament_match_reports WHERE match_id IN
          (SELECT id FROM tournament_matches WHERE tournament_id = 7 AND round = 2 AND position = 1);
        UPDATE tournament_matches SET walkover = 'home', decided_by = 1, decided_at = CURRENT_TIMESTAMP
          WHERE tournament_id = 7 AND round = 2 AND position = 1;
        UPDATE tournament_matches SET away_entry_id =
            (SELECT id FROM tournament_entries WHERE tournament_id = 7 AND seed = CASE WHEN third_place THEN 3 ELSE 2 END)
          WHERE tournament_id = 7 AND round = 3;`);
    }
    // Every other running tournament steps aside, so the wanted one is the first slide.
    if (tournamentSlides[path]) {
      await installation.sql(`UPDATE tournaments SET cancelled_at =
        CASE WHEN title = '${tournamentSlides[path]}' THEN NULL ELSE CURRENT_TIMESTAMP END WHERE started_at IS NOT NULL`);
    }
    let taken = 0;
    for (const size of widths) {
      for (const { id: skin } of reviewedSkins) {
        await installation.sql('DELETE FROM chat_read_states');
        await installation.sql('UPDATE tournament_team_invitations SET read_at = NULL');
        if (signedOut) {
          await signIn(context, role);
          signedOut = false;
        }
        // Connections held for `>>!limited` in the picture before.
        for (const holder of holders.splice(0)) holder.disconnect();
        const page = await context.newPage();
        await page.setViewportSize(size);
        // A click that opens the file selection uploads a small file, so the upload panel can be seen.
        // The image button of the page editor gets a real picture, so that its dialog can be seen.
        page.on('filechooser', (chooser) => void (async () => chooser.setFiles({
          name: 'screenshot.png', mimeType: 'image/png',
          buffer: (await chooser.element().getAttribute('accept'))?.startsWith('image/') ? solidPng(40, 90, 200) : Buffer.alloc(48_000),
        }))());
        const response = await page.goto(origin + path);
        await page.waitForLoadState('networkidle');
        if (path === '/screen?poll') await page.locator('.screen-options').waitFor({ timeout: 90_000 });
        // It follows the running tournaments, so it takes a while.
        if (path === '/screen?page') await page.locator('.screen-document').waitFor({ timeout: 90_000 });
        if (path === '/screen?results') await page.locator('.screen-results').waitFor({ timeout: 150_000 });
        const tournament = tournamentSlides[path];
        if (tournament) {
          await page.locator('.screen-slide-heading', { hasText: tournament }).waitFor({ timeout: 90_000 });
        }
        // Setting the attribute covers signed-out visitors too, whose skin cannot be saved.
        await page.evaluate((id) => { document.documentElement.dataset.skin = id; }, skin);
        const cells = [view.replaceAll('|', '\\|'), role, skin, size.width, response!.status()];
        let missing: string | undefined;
        for (const name of click?.split('>>') ?? []) {
          if (name === '!signed-out') {
            await page.context().request.post(`${origin}/logout`, { headers: { Origin: origin }, maxRedirects: 0 });
            signedOut = true;
            await page.getByRole('alert').first().waitFor();
            continue;
          }
          if (name === '!limited') {
            const cookie = (await context.cookies()).map(({ name: key, value }) => `${key}=${value}`).join('; ');
            // Away from the app first, so that the page's own connection does not count.
            const address = page.url();
            await page.goto('about:blank');
            for (let place = 0; place < 10; place++) {
              const holder = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
              await once(holder as never, 'connect');
              holders.push(holder);
            }
            await page.goto(address);
            await page.waitForLoadState('networkidle');
            await page.evaluate((id) => { document.documentElement.dataset.skin = id; }, skin);
            continue;
          }
          if (name === '!saved-elsewhere') {
            // Someone else saves what is open in the editor, so the next save conflicts.
            const saved = 'version = version + 1, updated_at = CURRENT_TIMESTAMP, updated_by = 2';
            const [, kind, id] = /(pages|announcements)\/(\d+)\/edit/.exec(page.url()) ?? [];
            const tournament = /tournaments\/(\d+)/.exec(page.url())?.[1];
            const sql = kind
              ? `UPDATE ${kind} SET ${saved}, body = E'Samstag ab 14 Uhr.\\nDie Finalrunden beginnen um 20 Uhr auf der Bühne.' WHERE id = ${id}`
              : page.url().endsWith('/admin/screen')
                ? 'UPDATE installation SET screen_slide_seconds = 60, screen_version = screen_version + 1, screen_edited_at = CURRENT_TIMESTAMP, screen_edited_by = 2'
                : tournament === undefined ? `UPDATE schedule_items SET ${saved}, location = 'Bühne'`
                  : page.url().endsWith('/edit')
                    ? `UPDATE tournaments SET version = version + 1, edited_at = CURRENT_TIMESTAMP, edited_by = 2, location = 'Bühne' WHERE id = ${tournament}`
                    : `UPDATE tournaments SET round_times_version = round_times_version + 1, round_times_edited_at = CURRENT_TIMESTAMP, round_times_edited_by = 2 WHERE id = ${tournament}`;
            await installation.sql(sql);
            continue;
          }
          if (name === '!no-answer') {
            await page.route('**/*', (route) => ['GET'].includes(route.request().method()) ? route.fallback() : route.abort());
            continue;
          }
          if (name.startsWith('!')) {
            await arrive(name.slice(1), role);
            // The tab waits a moment for the others before it shows the toast.
            await page.waitForTimeout(400);
            continue;
          }
          if (name.startsWith('=')) {
            const field = page.getByLabel('CSV-Text');
            await interactive(page.getByRole('button', { name: 'CSV-Datei wählen' }));
            await field.fill(imports[name.slice(1)]!);
            continue;
          }
          if (name.startsWith('#')) {
            const [id, value] = name.slice(1).split('=');
            const field = page.locator(`#${id}`);
            await (await interactive(field)).fill(value!);
            continue;
          }
          if (name === '@print') {
            await page.emulateMedia({ media: 'print' });
            continue;
          }
          const hover = name.startsWith('~');
          const label = hover ? name.slice(1) : name;
          // An open modal dialog covers the page, which may have controls of the same name.
          const dialog = page.locator('dialog[open]');
          const scope = await dialog.count() ? dialog : page;
          const target = scope.getByRole('button', { name: label, exact: true }).or(scope.getByRole('link', { name: label, exact: true }))
            .or(scope.getByRole('combobox', { name: label, exact: true })).or(scope.getByRole('option', { name: label, exact: true }))
            .or(scope.getByRole('radio', { name: label, exact: true })).or(scope.getByRole('switch', { name: label, exact: true }))
            .filter({ visible: true }).first();
          // A dialog may still be loading what the click asks for.
          await target.waitFor({ timeout: 3_000 }).catch(() => {});
          if (await target.count() === 0) {
            missing = name;
            break;
          }
          if (hover) await (await interactive(target)).hover();
          else await (await interactive(target)).click();
          await page.waitForLoadState('networkidle');
        }
        if (missing) {
          rows.push(`| – | ${cells.join(' | ')} | "${missing}" is not visible at this width |`);
          await page.close();
          continue;
        }
        await page.evaluate(() => document.fonts.ready);
        // Loading placeholders and late content appear after 300 ms.
        await page.waitForTimeout(500);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const slug = `${role}${path}${click ? `-${click}` : ''}`.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/-+$/, '');
        const file = `${index + 1}-${slug}-${skin}-${size.width}.png`;
        // Finishing the animations would run out the time of a toast.
        const animations = click?.includes('!') ? 'allow' : 'disabled';
        await page.screenshot({ path: folder + file, fullPage: !click, animations, caret: 'hide' });
        rows.push(`| ${file} | ${cells.join(' | ')} | ${overflow > 0 ? `${overflow} px horizontal overflow` : ''} |`);
        taken += 1;
        await page.close();
      }
    }
    assert.ok(taken, `"${click}" was not found on ${path} at any width.`);
  }
  writeFileSync(`${folder}index.md`, [
    '| File | View | Role | Skin | Width | Status | Note |', '| --- | --- | --- | --- | --- | --- | --- |', ...rows, '',
  ].join('\n'));
});
