import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('The announcement administration loads active and withdrawn announcements page by page.', async (t) => {
  const { installation, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Gast' AND g.name = 'Teilnehmer';
    INSERT INTO announcements (author_id, title, body, created_at, withdrawn_at)
      SELECT a.id, 'Meldung ' || lpad(n::text, 3, '0'), 'Text', TIMESTAMPTZ '2026-01-01 10:00:00+00' + n * interval '1 minute',
             CASE WHEN n % 4 = 0 THEN CURRENT_TIMESTAMP END
      FROM accounts a, generate_series(1, 130) n WHERE a.nickname = 'Admin';
  `);
  const cookieFor = async (nickname: string, password: string) => (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [admin, gast] = [await cookieFor('Admin', 'Admin-Test-123'), await cookieFor('Gast', 'Passwort-Test-1')];
  const ask = (query: string, cookie: string | null = admin) =>
    request(`/admin/api/announcements?${query}`, { headers: cookie ? { Cookie: cookie } : {} });
  type Page = { rows: { id: string; title: string; withdrawn: boolean }[]; next: string | null };
  const walk = async (status: string) => {
    const titles: string[] = [];
    let after: string | null = null;
    do {
      const response = await ask(`status=${status}${after ? `&after=${encodeURIComponent(after)}` : ''}`);
      assert.equal(response.status, 200);
      const page = await response.json() as Page;
      assert.ok(page.rows.length <= 50);
      assert.ok(page.rows.every((row) => row.withdrawn === (status === 'withdrawn')));
      titles.push(...page.rows.map((row) => row.title));
      after = page.next;
    } while (after);
    return titles;
  };

  await t.test('Every page returns at most 50 rows, newest first, without gaps or duplicates.', async () => {
    const active = await walk('active');
    assert.equal(active.length, 98);
    assert.equal(active[0], 'Meldung 130');
    assert.equal(new Set(active).size, 98);
    const withdrawn = await walk('withdrawn');
    assert.equal(withdrawn.length, 32);
    assert.equal(withdrawn[0], 'Meldung 128');
  });

  await t.test('The administration states the counts and shows only the first page of each group.', async () => {
    const html = await (await request('/admin/announcements', { headers: { Cookie: admin } })).text();
    assert.match(html, /Meldung 130/);
    // 50 active ones from the newest (130 down to 65) and all 32 withdrawn ones.
    assert.doesNotMatch(html, /Meldung 050/);
    assert.equal(new Set(html.match(/Meldung \d{3}/g)).size, 82);
  });

  await t.test('Only admins may ask, only with a valid status and a valid cursor.', async () => {
    assert.equal((await ask('status=active', null)).status, 401);
    assert.equal((await ask('status=active', gast)).status, 403);
    assert.equal((await ask('status=other')).status, 400);
    assert.equal((await ask('status=active&after=nonsense')).status, 400);
    assert.equal((await ask('')).status, 400);
  });
});
