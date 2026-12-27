// The database `npm run perf` measures against: a party of about 60 accounts with a few days of content.
// Everything is generated with set-based SQL, so seeding takes seconds. Times are spread over the last three days
// and every account's read baseline lies before them, so counters of unread content have real work to do.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { roundRobinSchedule } from '../../src/domain/tournament-groups';

export const size = {
  accounts: 60, teamGroups: 6, rooms: 8, roomMessages: 40_000, conversationMessages: 10_000,
  announcements: 200, commentsPerAnnouncement: 10, topPages: 20, subpages: 60,
  categories: 12, files: 5_000, uploads: 20, scheduleItems: 60,
};

// The matches of one group: its entries in the order of their seeds play a round robin.
const groupMatches = (tournament: string, group: number, count: number) => {
  const entry = (index: number) => `(SELECT id FROM tournament_entries WHERE tournament_id = ${tournament} AND group_number = ${group} ORDER BY seed OFFSET ${index} LIMIT 1)`;
  return roundRobinSchedule(count).map(({ matchday, position, home, away }) => `
INSERT INTO tournament_matches (tournament_id, group_number, round, position, home_entry_id, away_entry_id)
  VALUES (${tournament}, ${group}, ${matchday}, ${position}, ${entry(home)}, ${entry(away)});`).join('');
};

const accounts = `
INSERT INTO accounts (nickname, first_name, last_name, password_hash, seat, read_baseline_at)
SELECT 'perf' || lpad(n::text, 2, '0'), 'Vorname' || n, 'Nachname' || n, a.password_hash, 'P' || n, CURRENT_TIMESTAMP - interval '4 days'
FROM generate_series(1, ${size.accounts}) n, accounts a WHERE a.nickname = 'Admin';
UPDATE accounts SET read_baseline_at = CURRENT_TIMESTAMP - interval '4 days';
INSERT INTO group_memberships (account_id, group_id, joined_at)
SELECT a.id, i.participant_group_id, CURRENT_TIMESTAMP - interval '4 days' FROM accounts a, installation i WHERE left(a.nickname, 4) = 'perf';
-- Three organizers are administrators.
INSERT INTO group_memberships (account_id, group_id, joined_at)
SELECT a.id, i.admin_group_id, CURRENT_TIMESTAMP - interval '4 days' FROM accounts a, installation i WHERE a.nickname IN ('perf58', 'perf59', 'perf60');
-- Six teams of ten; perf01 belongs to the first two.
INSERT INTO groups (name, color) SELECT 'Team ' || n, (ARRAY['green', 'orange', 'blue', 'purple', 'teal', 'pink'])[n] FROM generate_series(1, ${size.teamGroups}) n;
INSERT INTO group_memberships (account_id, group_id, joined_at)
SELECT a.id, g.id, CURRENT_TIMESTAMP - interval '4 days' FROM groups g
JOIN accounts a ON left(a.nickname, 4) = 'perf' AND substr(a.nickname, 5)::int BETWEEN (substr(g.name, 6)::int - 1) * 10 + 1 AND substr(g.name, 6)::int * 10
WHERE left(g.name, 5) = 'Team ';
INSERT INTO group_memberships (account_id, group_id, joined_at)
SELECT a.id, g.id, CURRENT_TIMESTAMP - interval '4 days' FROM accounts a, groups g WHERE a.nickname = 'perf01' AND g.name = 'Team 2';
INSERT INTO group_grants (group_id, action_key) SELECT id, 'schedule.manage' FROM groups WHERE name = 'Team 1';
`;

const chat = `
INSERT INTO chat_rooms (name, created_at) SELECT 'Raum ' || n, CURRENT_TIMESTAMP - interval '4 days' FROM generate_series(1, ${size.rooms}) n;
-- Raum 1 to 4 are open to everybody, Raum 5 to 8 to one team each.
INSERT INTO chat_room_grants (room_id, group_id, access, granted_at)
SELECT r.id, i.participant_group_id, 'write', CURRENT_TIMESTAMP - interval '4 days' FROM chat_rooms r, installation i WHERE r.name IN ('Raum 1', 'Raum 2', 'Raum 3', 'Raum 4');
INSERT INTO chat_room_grants (room_id, group_id, access, granted_at)
SELECT r.id, g.id, 'write', CURRENT_TIMESTAMP - interval '4 days'
FROM chat_rooms r JOIN groups g ON g.name = 'Team ' || (substr(r.name, 6)::int - 3) WHERE r.name IN ('Raum 5', 'Raum 6', 'Raum 7', 'Raum 8');
WITH p AS (SELECT array_agg(id ORDER BY id) AS ids FROM accounts WHERE left(nickname, 4) = 'perf')
INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
SELECT p.ids[1 + n % ${size.accounts}], CASE WHEN n % 2 = 0 THEN 1 ELSE 2 + ((n / 2) % ${size.rooms}) END, gen_random_uuid(),
  'Nachricht ' || n || ': Wer hat noch ein Netzwerkkabel, einen Controller oder einen freien Platz am Tisch?',
  CURRENT_TIMESTAMP - interval '70 hours' + n * interval '6 seconds'
FROM p, generate_series(1, ${size.roomMessages}) n;
-- One in a hundred messages was removed by moderation.
UPDATE chat_messages SET body = NULL, removed_at = created_at + interval '1 minute' WHERE room_id IS NOT NULL AND id % 100 = 0;

-- About 150 direct conversations, perf01 takes part in some of them, each with several messages.
WITH p AS (SELECT id FROM accounts WHERE left(nickname, 4) = 'perf')
INSERT INTO direct_conversations (first_account_id, second_account_id, created_at)
SELECT a.id, b.id, CURRENT_TIMESTAMP - interval '3 days' FROM p a JOIN p b ON a.id < b.id
WHERE (a.id * 31 + b.id * 17) % 12 = 0 OR (a.id = (SELECT min(id) FROM p) AND b.id <= (SELECT min(id) FROM p) + 10);
WITH c AS (
  SELECT array_agg(id ORDER BY id) AS ids, array_agg(first_account_id ORDER BY id) AS first, array_agg(second_account_id ORDER BY id) AS second,
    count(*)::int AS total FROM direct_conversations)
INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
SELECT CASE WHEN n % 2 = 0 THEN c.first[1 + n % c.total] ELSE c.second[1 + n % c.total] END, c.ids[1 + n % c.total], gen_random_uuid(),
  'Direkt ' || n || ': Treffen wir uns gleich am Infotisch?', CURRENT_TIMESTAMP - interval '69 hours' + n * interval '25 seconds'
FROM c, generate_series(1, ${size.conversationMessages}) n;

-- Read states: each account has read up to a few dozen messages before the newest one of rooms 1 to 5 and of its conversations.
INSERT INTO chat_read_states (account_id, room_id, last_read_created_at, last_read_message_id)
SELECT a.id, r.id, m.created_at, m.id FROM accounts a CROSS JOIN (SELECT id FROM chat_rooms WHERE id <= 5) r
CROSS JOIN LATERAL (SELECT created_at, id FROM chat_messages WHERE room_id = r.id ORDER BY created_at DESC, id DESC OFFSET (a.id * 13) % 200 LIMIT 1) m
WHERE left(a.nickname, 4) = 'perf';
INSERT INTO chat_read_states (account_id, conversation_id, last_read_created_at, last_read_message_id)
SELECT a.id, c.id, m.created_at, m.id FROM accounts a JOIN direct_conversations c ON a.id IN (c.first_account_id, c.second_account_id)
CROSS JOIN LATERAL (SELECT created_at, id FROM chat_messages WHERE conversation_id = c.id ORDER BY created_at DESC, id DESC OFFSET (a.id * 7) % 20 LIMIT 1) m
WHERE left(a.nickname, 4) = 'perf' AND (a.id + c.id) % 2 = 0;
INSERT INTO chat_favorites (account_id, room_id) SELECT a.id, 2 FROM accounts a WHERE left(a.nickname, 4) = 'perf' AND a.nickname <> 'perf01';
INSERT INTO chat_favorites (account_id, room_id) SELECT a.id, 1 FROM accounts a WHERE a.nickname = 'perf01';
INSERT INTO chat_favorites (account_id, conversation_id) SELECT a.id, c.id FROM accounts a JOIN direct_conversations c ON c.first_account_id = a.id WHERE left(a.nickname, 4) = 'perf' AND c.id % 3 = 0;
`;

const content = `
INSERT INTO pages (author_id, title, body, navigation_added_at)
SELECT a.id, 'Seite ' || n, E'## Überschrift ' || n || E'\\n\\n' || repeat('Text mit **fetten** Wörtern, einer [Verknüpfung](https://example.test) und einer Liste:' || E'\\n\\n- Punkt\\n- Noch ein Punkt\\n\\n', 12),
  CURRENT_TIMESTAMP - n * interval '1 minute'
FROM accounts a, generate_series(1, ${size.topPages}) n WHERE a.nickname = 'Admin';
INSERT INTO pages (author_id, title, body, parent_id)
SELECT a.id, 'Unterseite ' || n, E'## Unterseite ' || n || E'\\n\\n' || repeat('Mehr Text für die Unterseite, mit **Betonung**. ', 20),
  (SELECT id FROM pages WHERE title = 'Seite ' || (1 + n % ${size.topPages}))
FROM accounts a, generate_series(1, ${size.subpages}) n WHERE a.nickname = 'Admin';
INSERT INTO page_readers (page_id, group_id) SELECT p.id, g.id FROM pages p, groups g WHERE p.title IN ('Seite 5', 'Seite 15', 'Unterseite 5') AND g.name = 'Team 1';
INSERT INTO page_readers (page_id, group_id) SELECT p.id, g.id FROM pages p, groups g WHERE p.title IN ('Seite 6', 'Unterseite 6') AND g.name = 'Team 5';
-- One image per page, with the 1 KB content the files have.
INSERT INTO page_images (page_id, uploader_id, name, storage_key, mime_type, size_bytes, width, height)
SELECT p.id, p.author_id, 'bild.png', gen_random_uuid(), 'image/png', 1024, 800, 600 FROM pages p ORDER BY p.id;

INSERT INTO announcements (author_id, title, body, created_at, withdrawn_at)
SELECT a.id, 'Ankündigung ' || n, E'Hinweis ' || n || E': **Bitte beachten**, die Details stehen auf der Seite.\\n\\n' || repeat('Weiterer Text. ', 30),
  CURRENT_TIMESTAMP - interval '70 hours' + n * interval '20 minutes', CASE WHEN n % 25 = 0 THEN CURRENT_TIMESTAMP END
FROM accounts a, generate_series(1, ${size.announcements}) n WHERE a.nickname = 'Admin';
-- Every fifth announcement goes to two teams only.
INSERT INTO announcement_audience (announcement_id, group_id)
SELECT a.id, g.id FROM announcements a, groups g WHERE a.title ~ '^Ankündigung [0-9]*[05]$' AND g.name IN ('Team 1', 'Team 4');
-- The announcement the measurements use carries a poll, so its editor and the closing of it are measured.
INSERT INTO announcement_polls (announcement_id, question) SELECT id, 'Was essen wir?' FROM announcements WHERE title = 'Ankündigung 101';
INSERT INTO announcement_poll_options (announcement_id, position, label)
SELECT a.id, o.position, o.label FROM announcements a, (VALUES (0, 'Pizza'), (1, 'Nudeln'), (2, 'Burger')) AS o(position, label) WHERE a.title = 'Ankündigung 101';
WITH p AS (SELECT array_agg(id ORDER BY id) AS ids FROM accounts WHERE left(nickname, 4) = 'perf')
INSERT INTO announcement_comments (announcement_id, author_id, body, created_at)
SELECT a.id, p.ids[1 + (a.id + c) % ${size.accounts}], 'Kommentar ' || c || ': Danke für die Info, wir sind dabei.',
  a.created_at + c * interval '3 minutes'
FROM p, announcements a, generate_series(1, ${size.commentsPerAnnouncement}) c;
INSERT INTO announcement_reads (account_id, announcement_id)
SELECT acc.id, a.id FROM accounts acc, announcements a WHERE left(acc.nickname, 4) = 'perf' AND (a.id + acc.id) % 3 = 0;

INSERT INTO schedule_items (title, starts_at, ends_at, location, description, author_id)
SELECT 'Programmpunkt ' || n, CURRENT_TIMESTAMP - interval '1 day' + n * interval '1 hour',
  CASE WHEN n % 2 = 0 THEN CURRENT_TIMESTAMP - interval '1 day' + n * interval '1 hour' + interval '45 minutes' END,
  'Halle ' || (n % 5), 'Beschreibung mit **Betonung** für Punkt ' || n, a.id
FROM accounts a, generate_series(1, ${size.scheduleItems}) n WHERE a.nickname = 'Admin';
`;

const files = `
INSERT INTO file_categories (name) SELECT 'Kategorie ' || n FROM generate_series(1, ${size.categories}) n;
INSERT INTO file_category_grants (category_id, group_id, access)
SELECT c.id, i.participant_group_id, CASE WHEN c.name IN ('Kategorie 1', 'Kategorie 2', 'Kategorie 3') THEN 'upload' ELSE 'download' END
FROM file_categories c, installation i;
INSERT INTO file_category_grants (category_id, group_id, access) SELECT c.id, g.id, 'upload' FROM file_categories c, groups g WHERE c.name = 'Kategorie 4' AND g.name = 'Team 1';
WITH p AS (SELECT array_agg(id ORDER BY id) AS ids FROM accounts WHERE left(nickname, 4) = 'perf'),
  c AS (SELECT array_agg(id ORDER BY id) AS ids FROM file_categories)
INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id, uploaded_at)
SELECT c.ids[1 + n % ${size.categories}], 'datei-' || n || '.zip', gen_random_uuid(), 1024, 'application/zip', sha256(n::text::bytea),
  p.ids[1 + n % ${size.accounts}], CURRENT_TIMESTAMP - interval '70 hours' + n * interval '50 seconds'
FROM p, c, generate_series(1, ${size.files}) n;
INSERT INTO upload_sessions (account_id, category_id, file_name, mime_type, storage_key, source_last_modified, declared_size, received_bytes)
SELECT a.id, (SELECT min(id) FROM file_categories), 'upload-' || n || '.zip', 'application/zip', gen_random_uuid(), CURRENT_TIMESTAMP, 5000000, n * 100000
FROM accounts a, generate_series(1, ${size.uploads}) n WHERE a.nickname = 'perf' || lpad(((n % ${size.accounts}) + 1)::text, 2, '0');
`;

// Ten tournaments of every format, in the states a party passes through. Nine of them are started or open;
// "Ranglisten-Test" has attempts that are accepted, rejected and still open.
const tournaments = `
INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, third_place, drawn_entries, started_at, created_by)
SELECT 'K.-o.-Turnier 32', 'knockout', 32, CURRENT_TIMESTAMP - interval '2 hours', CURRENT_TIMESTAMP - interval '3 hours', true, 32, CURRENT_TIMESTAMP - interval '2 hours', a.id
FROM accounts a WHERE a.nickname = 'Admin';
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed)
SELECT t.id, 'solo', a.id, row_number() OVER (ORDER BY a.id) FROM tournaments t, (SELECT id FROM accounts WHERE left(nickname, 4) = 'perf' ORDER BY id LIMIT 32) a WHERE t.title = 'K.-o.-Turnier 32';
-- Rounds 1 and 2 are played (the home side always wins), round 3 is ready, the rest is still empty.
INSERT INTO tournament_matches (tournament_id, round, position, third_place, home_entry_id, away_entry_id, home_score, away_score, decided_by, decided_at)
SELECT t.id, 1, p, false, h.id, a.id, 2, 1, (SELECT id FROM accounts WHERE nickname = 'Admin'), CURRENT_TIMESTAMP - interval '90 minutes'
FROM tournaments t, generate_series(0, 15) p
JOIN LATERAL (SELECT id FROM tournament_entries e WHERE e.tournament_id = (SELECT id FROM tournaments WHERE title = 'K.-o.-Turnier 32') AND e.seed = 2 * p + 1) h ON true
JOIN LATERAL (SELECT id FROM tournament_entries e WHERE e.tournament_id = (SELECT id FROM tournaments WHERE title = 'K.-o.-Turnier 32') AND e.seed = 2 * p + 2) a ON true
WHERE t.title = 'K.-o.-Turnier 32';
INSERT INTO tournament_matches (tournament_id, round, position, third_place, home_entry_id, away_entry_id, home_score, away_score, decided_by, decided_at)
SELECT t.id, 2, p, false, h.id, a.id, 3, 0, (SELECT id FROM accounts WHERE nickname = 'Admin'), CURRENT_TIMESTAMP - interval '60 minutes'
FROM tournaments t, generate_series(0, 7) p
JOIN LATERAL (SELECT id FROM tournament_entries e WHERE e.tournament_id = (SELECT id FROM tournaments WHERE title = 'K.-o.-Turnier 32') AND e.seed = 4 * p + 1) h ON true
JOIN LATERAL (SELECT id FROM tournament_entries e WHERE e.tournament_id = (SELECT id FROM tournaments WHERE title = 'K.-o.-Turnier 32') AND e.seed = 4 * p + 3) a ON true
WHERE t.title = 'K.-o.-Turnier 32';
INSERT INTO tournament_matches (tournament_id, round, position, third_place, home_entry_id, away_entry_id)
SELECT t.id, 3, p, false, h.id, a.id
FROM tournaments t, generate_series(0, 3) p
JOIN LATERAL (SELECT id FROM tournament_entries e WHERE e.tournament_id = (SELECT id FROM tournaments WHERE title = 'K.-o.-Turnier 32') AND e.seed = 8 * p + 1) h ON true
JOIN LATERAL (SELECT id FROM tournament_entries e WHERE e.tournament_id = (SELECT id FROM tournaments WHERE title = 'K.-o.-Turnier 32') AND e.seed = 8 * p + 5) a ON true
WHERE t.title = 'K.-o.-Turnier 32';
INSERT INTO tournament_matches (tournament_id, round, position, third_place)
SELECT t.id, v.round, v.position, v.third FROM tournaments t, (VALUES (4, 0, false), (4, 1, false), (5, 0, false), (5, 0, true)) AS v(round, position, third)
WHERE t.title = 'K.-o.-Turnier 32';
INSERT INTO tournament_match_reports (match_id, side, reported_by, home_score, away_score, reported_at)
SELECT m.id, 'away', e.account_id, 1, 2, CURRENT_TIMESTAMP - interval '5 minutes'
FROM tournament_matches m JOIN tournament_entries e ON e.id = m.away_entry_id
WHERE m.tournament_id = (SELECT id FROM tournaments WHERE title = 'K.-o.-Turnier 32') AND m.round = 3 AND m.position < 2;

-- Group stage: 16 entries in four groups of four.
INSERT INTO tournaments (title, format, max_participants, group_count, advancing, starts_at, registration_closes_at, third_place, drawn_entries, started_at, created_by)
SELECT 'Gruppenturnier', 'groups', 16, 4, 2, CURRENT_TIMESTAMP - interval '2 hours', CURRENT_TIMESTAMP - interval '3 hours', true, 16, CURRENT_TIMESTAMP - interval '2 hours', a.id
FROM accounts a WHERE a.nickname = 'Admin';
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed, group_number)
SELECT t.id, 'solo', a.id, a.n, 1 + (a.n - 1) % 4
FROM tournaments t, (SELECT id, row_number() OVER (ORDER BY id) AS n FROM accounts WHERE left(nickname, 4) = 'perf' ORDER BY id OFFSET 10 LIMIT 16) a
WHERE t.title = 'Gruppenturnier';
${[1, 2, 3, 4].map((group) => groupMatches("(SELECT id FROM tournaments WHERE title = 'Gruppenturnier')", group, 4)).join('')}
UPDATE tournament_matches SET home_score = 21, away_score = 15, decided_by = (SELECT id FROM accounts WHERE nickname = 'Admin'), decided_at = CURRENT_TIMESTAMP - interval '30 minutes'
WHERE tournament_id = (SELECT id FROM tournaments WHERE title = 'Gruppenturnier') AND round <= 2;

-- League: eight entries.
INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, third_place, drawn_entries, started_at, created_by)
SELECT 'Liga', 'round_robin', 8, CURRENT_TIMESTAMP - interval '2 hours', CURRENT_TIMESTAMP - interval '3 hours', false, 8, CURRENT_TIMESTAMP - interval '2 hours', a.id
FROM accounts a WHERE a.nickname = 'Admin';
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed, group_number)
SELECT t.id, 'solo', a.id, a.n, 1 FROM tournaments t, (SELECT id, row_number() OVER (ORDER BY id) AS n FROM accounts WHERE left(nickname, 4) = 'perf' ORDER BY id LIMIT 8) a
WHERE t.title = 'Liga';
${groupMatches("(SELECT id FROM tournaments WHERE title = 'Liga')", 1, 8)}
UPDATE tournament_matches SET home_score = 3, away_score = 1, decided_by = (SELECT id FROM accounts WHERE nickname = 'Admin'), decided_at = CURRENT_TIMESTAMP - interval '30 minutes'
WHERE tournament_id = (SELECT id FROM tournaments WHERE title = 'Liga') AND round <= 3;

-- Leaderboard with 40 entries and three attempts each.
INSERT INTO tournaments (title, format, scoring, attempt_limit, max_participants, starts_at, registration_closes_at, started_at, created_by)
SELECT 'Ranglisten-Test', 'leaderboard', 'time', 3, NULL, CURRENT_TIMESTAMP - interval '2 hours', CURRENT_TIMESTAMP - interval '2 hours', CURRENT_TIMESTAMP - interval '90 minutes', a.id
FROM accounts a WHERE a.nickname = 'Admin';
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id)
SELECT t.id, 'solo', a.id FROM tournaments t, (SELECT id FROM accounts WHERE left(nickname, 4) = 'perf' ORDER BY id LIMIT 40) a WHERE t.title = 'Ranglisten-Test';
INSERT INTO tournament_attempts (tournament_id, entry_id, value, reported_by, reported_at, status, decided_by, decided_at)
SELECT e.tournament_id, e.id, 3000 + (e.id * 37 + k * 911) % 9000, e.account_id, CURRENT_TIMESTAMP - (40 - k * 10) * interval '1 minute',
  CASE k WHEN 1 THEN 'accepted' WHEN 2 THEN 'rejected' ELSE 'open' END,
  CASE WHEN k < 3 THEN (SELECT id FROM accounts WHERE nickname = 'Admin') END, CASE WHEN k < 3 THEN CURRENT_TIMESTAMP END
FROM tournament_entries e, generate_series(1, 3) k WHERE e.tournament_id = (SELECT id FROM tournaments WHERE title = 'Ranglisten-Test');

-- Team tournament open for registration: eight teams of two.
INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, entry_kind, team_size, substitutes, created_by)
SELECT 'Teamturnier', 'knockout', 16, CURRENT_TIMESTAMP + interval '1 day', CURRENT_TIMESTAMP + interval '20 hours', 'team', 2, 1, a.id
FROM accounts a WHERE a.nickname = 'Admin';
${Array.from({ length: 8 }, (_, team) => `
WITH team AS (
  INSERT INTO tournament_teams (tournament_id, name, open, captain_id)
  SELECT t.id, 'Team Nr ${team + 1}', false, c.id FROM tournaments t, accounts c WHERE t.title = 'Teamturnier' AND c.nickname = 'perf${String(20 + team * 2 + 1).padStart(2, '0')}' RETURNING id, tournament_id
)
INSERT INTO tournament_team_members (team_id, tournament_id, account_id)
SELECT team.id, team.tournament_id, a.id FROM team, accounts a WHERE a.nickname IN ('perf${String(20 + team * 2 + 1).padStart(2, '0')}', 'perf${String(20 + team * 2 + 2).padStart(2, '0')}');
INSERT INTO tournament_entries (tournament_id, entry_kind, team_id)
SELECT team.tournament_id, 'team', team.id FROM tournament_teams team WHERE team.name = 'Team Nr ${team + 1}';`).join('')}

-- Five more tournaments still open for registration.
INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, location, game_mode, rules, created_by)
SELECT 'Offenes Turnier ' || n, 'knockout', 8 * n, CURRENT_TIMESTAMP + n * interval '3 hours', CURRENT_TIMESTAMP + n * interval '2 hours', 'Halle ' || n, 'Best of 3',
  E'Regeln:\\n\\n- Pünktlich sein\\n- **Fair** spielen', a.id
FROM accounts a, generate_series(1, 5) n WHERE a.nickname = 'Admin';
INSERT INTO tournament_entries (tournament_id, entry_kind, account_id)
SELECT t.id, 'solo', a.id FROM tournaments t
JOIN LATERAL (SELECT id, row_number() OVER (ORDER BY id) AS n FROM accounts WHERE left(nickname, 4) = 'perf' ORDER BY id) a
  ON a.n <= 4 + 2 * substr(t.title, 17)::int
WHERE t.title LIKE 'Offenes Turnier %';
`;

// A busy weekend in the log of administrative actions.
const log = `
INSERT INTO admin_events (created_at, actor_id, actor_name, action, target_kind, target_id, target_name, summary)
SELECT CURRENT_TIMESTAMP - make_interval(secs => 20000 - n), a.id, a.nickname, 'account.disabled', 'account', a.id, a.nickname,
       'Disabled account "' || a.nickname || '" (#' || a.id || ')'
FROM generate_series(1, 20000) n
JOIN LATERAL (SELECT id, nickname FROM accounts ORDER BY id OFFSET n % 20 LIMIT 1) a ON true;
`;

export const seedStatements = [accounts, chat, content, files, tournaments, log];

// The content of every file entry, so a download finds its bytes.
export async function writeFileContents(filesDir: string, keys: string[]) {
  const directory = join(filesDir, 'content');
  await mkdir(directory, { recursive: true });
  const content = Buffer.alloc(1024, 'Leetnet');
  for (let start = 0; start < keys.length; start += 200) {
    await Promise.all(keys.slice(start, start + 200).map((key) => writeFile(join(directory, key), content)));
  }
}
