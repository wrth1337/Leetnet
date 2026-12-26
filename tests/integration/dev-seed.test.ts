import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyPassword } from '../../src/server/accounts/password';
import { demoAnnouncements, demoPages, demoPeople, demoSchedule, textsIn } from '../demo/party';
import { copiedDatabase } from '../fixtures/web-app';

const run = promisify(execFile);
const cli = fileURLToPath(new URL('../demo/cli.ts', import.meta.url));
const password = 'Admin-Test-123';

const counts = `SELECT (SELECT count(*) FROM accounts), (SELECT count(*) FROM groups), (SELECT count(*) FROM pages),
  (SELECT count(*) FROM announcements), (SELECT count(*) FROM announcement_comments), (SELECT count(*) FROM schedule_items)`;
const further = `SELECT (SELECT count(*) FROM chat_messages), (SELECT count(*) FROM files), (SELECT count(*) FROM tournaments),
  (SELECT count(*) FROM announcement_polls), (SELECT count(*) FROM announcement_poll_votes)`;

test('the demo party fills an empty database once', async (t) => {
  const { installation, database, drop } = await copiedDatabase(password);
  t.after(drop);
  const filesDir = await mkdtemp(join(tmpdir(), 'leetnet-demo-files-'));
  t.after(() => rm(filesDir, { recursive: true, force: true }));
  const seed = async () => (await run(process.execPath, ['--conditions=react-server', '--import', 'tsx', cli], {
    env: { ...process.env, ...database, LEETNET_ADMIN_PASSWORD: password, LEETNET_FILES_DIR: filesDir, LEETNET_FILES_RESERVE_MB: '0' },
  })).stdout;

  assert.match(await seed(), /Development data added\.\n.*password "Admin-Test-123"/);
  const filled = await installation.sql(counts);
  const t9n = textsIn('de');
  const comments = demoAnnouncements(t9n).flatMap((entry) => entry.comments ?? []).length;
  const pages = demoPages(t9n).flatMap((page) => [page, ...page.children ?? []]).length;
  assert.equal(filled, [demoPeople.length + 1, 6, pages, demoAnnouncements(t9n).length, comments, demoSchedule(t9n).length].join('|'));

  assert.equal(await installation.sql('SELECT count(*), count(page_id), max(size_bytes) < 10000 FROM page_images'), '2|2|t');

  const hash = await installation.sql("SELECT password_hash FROM accounts WHERE nickname = 'Bea'");
  assert.ok(await verifyPassword(password, hash));
  // Running, over and ahead, so the home page has something for "now" and "next".
  assert.equal(await installation.sql(`SELECT count(*) FILTER (WHERE ends_at < now()) > 0,
    count(*) FILTER (WHERE starts_at <= now() AND ends_at > now()) > 0, count(*) FILTER (WHERE starts_at > now()) > 0
    FROM schedule_items`), 't|t|t');

  const [messages, files, tournaments, polls] = (await installation.sql(further)).split('|').map(Number);
  assert.ok(messages! >= 200, `${messages} messages`);
  assert.deepEqual([files, tournaments, polls], [(await readdir(filesDir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).length - 2, 6, 4]);
  // Every format, and every state that the lists tell apart.
  assert.equal(await installation.sql("SELECT string_agg(DISTINCT format, ',' ORDER BY format) FROM tournaments"),
    'groups,knockout,leaderboard,round_robin');
  assert.equal(await installation.sql(`SELECT count(*) FILTER (WHERE started_at IS NULL AND registration_closes_at > now()),
    (SELECT count(*) FROM tournament_matches m JOIN tournament_match_reports r ON r.match_id = m.id
     JOIN tournament_entries e ON e.id IN (m.home_entry_id, m.away_entry_id) AND e.id <> (CASE r.side WHEN 'home' THEN m.home_entry_id ELSE m.away_entry_id END)
     JOIN accounts a ON a.id = e.account_id WHERE m.home_score IS NULL AND a.nickname = 'Jule')
    FROM tournaments`), '1|1');

  const before = await installation.sql(further);
  assert.match(await seed(), /Development data skipped/);
  assert.equal(await installation.sql(counts), filled);
  assert.equal(await installation.sql(further), before);
});
