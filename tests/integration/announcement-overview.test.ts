import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

type List = { announcements: { id: string; title: string }[]; nextCursor: string | null };

test('The overview lists active announcements, newest first, and loads 20 older ones at a time without duplicates.', async (t) => {
  const { installation, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Gast', 'Gast', 'Beispiel', '${hash}')`);
  const cookieFor = async (nickname: string, password: string) => (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [admin, guest] = [await cookieFor('Admin', 'Admin-Test-123'), await cookieFor('Gast', 'Passwort-Test-1')];
  const get = (path: string, cookie: string) => request(path, { headers: { Cookie: cookie } });
  const page = async (cookie: string) => {
    const response = await get('/announcements', cookie);
    assert.equal(response.status, 200);
    return response.text();
  };
  const load = async (before: string | null) => {
    const response = await get(`/announcements/list${before === null ? '' : `?before=${before}`}`, guest);
    assert.equal(response.status, 200);
    return await response.json() as List;
  };

  assert.match(await page(guest), /Keine aktuellen Ankündigungen\./);

  // 45 published ones. Three at a time share their moment, so the id decides, also across the end of a part;
  // neighbouring moments differ by a single microsecond. The withdrawn ones lie in between.
  await installation.sql(`
    INSERT INTO announcements (author_id, title, body, created_at)
      SELECT a.id, 'Meldung-' || n, 'Text', TIMESTAMPTZ '2026-01-01 12:00:00+00' + (n / 3) * INTERVAL '1 microsecond'
      FROM accounts a, generate_series(1, 45) AS n WHERE a.nickname = 'Admin';
    INSERT INTO announcements (author_id, title, body, created_at, withdrawn_at)
      SELECT a.id, 'Zurückgezogen-' || n, 'Text', TIMESTAMPTZ '2026-01-01 12:00:00+00' + n * INTERVAL '1 microsecond', CURRENT_TIMESTAMP
      FROM accounts a, generate_series(1, 15) AS n WHERE a.nickname = 'Admin';
  `);
  const expected = (await installation.sql(
    'SELECT id FROM announcements WHERE withdrawn_at IS NULL ORDER BY created_at DESC, id DESC')).split('\n');

  const first = await load(null);
  assert.equal(first.announcements.length, 20);
  // Something published in the meantime does not shift the older parts.
  await installation.sql("INSERT INTO announcements (author_id, title, body) SELECT id, 'Ganz neu', 'Text' FROM accounts WHERE nickname = 'Admin'");
  const second = await load(first.nextCursor);
  const third = await load(second.nextCursor);
  assert.deepEqual([second.announcements.length, third.announcements.length, third.nextCursor], [20, 5, null]);
  assert.deepEqual([first, second, third].flatMap((part) => part.announcements.map((item) => item.id)), expected);

  // Exactly 20 left: nothing older is offered.
  await installation.sql(`DELETE FROM announcements WHERE id IN (${third.announcements.map((item) => item.id).join(',')})`);
  assert.equal((await load(second.nextCursor)).announcements.length, 0);
  assert.equal((await load(first.nextCursor)).nextCursor, null);

  const html = await page(guest);
  assert.equal(html.match(/<li class="home-announcement">/g)?.length, 20);
  assert.match(html, /Ganz neu/);
  assert.match(html, /Weitere laden/);
  assert.doesNotMatch(html, /Zurückgezogen-|Ankündigung verfassen|Zurückgenommene/);
  const forAdmin = await page(admin);
  assert.match(forAdmin, /Ankündigung verfassen/);
  assert.match(forAdmin, /href="\/announcements\/withdrawn"/);

  assert.equal((await request('/announcements/list')).status, 401);
  for (const before of ['', 'x', '12', '12.0', '1.2.3', '99999999999999999.1']) {
    assert.equal((await get(`/announcements/list?before=${before}`, guest)).status, 400, `cursor "${before}"`);
  }
});
