// What `npm run perf` and `npm run perf:load` share: the production app on a large database, the ids the targets
// need and a way to sign in.
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';
import { seedStatements, size, writeFileContents } from './seed';
import type { Ids } from './targets';

export const password = 'Admin-Test-123';

export async function prepare(t: TestContext) {
  const app = await startInstalledWebApp(t, password, { env: {
    LEETNET_SESSION_SWEEP_SECONDS: '3600',
    // So that the help page on the certificate exists; the app itself still speaks HTTP.
    LEETNET_HTTPS: 'on',
    // The inspector (loopback, any free port) lets the measurement collect garbage, see memory.ts.
    NODE_OPTIONS: '--inspect=127.0.0.1:0',
  } });
  const sql = app.installation.sql;
  const one = async (statement: string) => {
    const value = await sql(statement);
    assert.ok(value, `No result for: ${statement}`);
    return value.split('\n')[0]!;
  };

  console.log('Seeding ...');
  const seedStart = performance.now();
  for (const statement of seedStatements) await sql(statement);
  await sql('ANALYZE');
  await writeFileContents(app.filesDir, (await sql('SELECT storage_key FROM files UNION ALL SELECT storage_key FROM page_images')).split('\n'));
  assert.equal(await one('SELECT count(*) FROM files'), String(size.files));
  assert.ok(Number(await one('SELECT count(*) FROM chat_messages')) >= size.roomMessages + size.conversationMessages);
  console.log(`Seeded in ${Math.round((performance.now() - seedStart) / 1000)} s.`);

  const title = (name: string) => one(`SELECT id FROM tournaments WHERE title = '${name}'`);
  const ids: Ids = {
    room: await one("SELECT id FROM chat_rooms WHERE name = 'Raum 1'"),
    busyRoom: await one('SELECT id FROM chat_rooms WHERE is_system'),
    conversationPartner: await one(`SELECT CASE WHEN c.first_account_id = p.id THEN c.second_account_id ELSE c.first_account_id END
      FROM direct_conversations c, accounts p WHERE p.nickname = 'perf01' AND p.id IN (c.first_account_id, c.second_account_id) ORDER BY c.id LIMIT 1`),
    announcement: await one("SELECT id FROM announcements WHERE title = 'Ankündigung 101'"),
    pollOption: await one("SELECT o.id FROM announcement_poll_options o JOIN announcements n ON n.id = o.announcement_id WHERE n.title = 'Ankündigung 101' AND o.position = 0"),
    page: await one("SELECT id FROM pages WHERE title = 'Seite 3'"),
    subpage: await one("SELECT id FROM pages WHERE title = 'Unterseite 7'"),
    pageImage: await one('SELECT min(id) FROM page_images'),
    category: await one("SELECT id FROM file_categories WHERE name = 'Kategorie 1'"),
    file: await one("SELECT id FROM files WHERE category_id = (SELECT id FROM file_categories WHERE name = 'Kategorie 1') ORDER BY id LIMIT 1"),
    scheduleItem: await one("SELECT id FROM schedule_items ORDER BY id LIMIT 1"),
    knockout: await title('K.-o.-Turnier 32'),
    groups: await title('Gruppenturnier'),
    league: await title('Liga'),
    leaderboard: await title('Ranglisten-Test'),
    team: await title('Teamturnier'),
    open: await title('Offenes Turnier 2'),
    account: await one("SELECT id FROM accounts WHERE nickname = 'perf02'"),
    participants: [],
  };

  const cookieOf = async (nickname: string) => {
    const response = await app.login(nickname, password);
    const cookie = response.headers.getSetCookie().find((value) => value.startsWith('leetnet_session='));
    assert.ok(cookie, `${nickname} could not sign in (${response.status}).`);
    return cookie.split(';')[0]!;
  };
  return { app, ids, cookieOf };
}
