import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Alle Seiten sind für jedes Konto auffindbar; zurückgenommene Ankündigungen sieht nur, wer sie wieder veröffentlichen darf.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion'), ('Küche');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'pages.publish' FROM groups WHERE name = 'Redaktion';
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'announcements.publish' FROM groups WHERE name = 'Küche';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Martina', 'Martina', 'Beispiel', '${hash}'), ('Koch', 'Kai', 'Beispiel', '${hash}'), ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname = 'Martina' AND g.name = 'Redaktion') OR (a.nickname = 'Koch' AND g.name = 'Küche')
       OR (a.nickname = 'Gast' AND g.name = 'Teilnehmer');
    INSERT INTO pages (author_id, title, body, created_at)
    SELECT id, 'Alte Anreise', 'Text', CURRENT_TIMESTAMP - INTERVAL '30 days' FROM accounts WHERE nickname = 'Martina';
    INSERT INTO pages (author_id, title, body)
    SELECT a.id, 'Neuigkeit ' || n, 'Text' FROM accounts a CROSS JOIN generate_series(1, 10) AS n WHERE a.nickname = 'Admin';
    INSERT INTO announcements (author_id, title, body, withdrawn_at)
    SELECT a.id, v.title, 'Text', v.withdrawn_at FROM accounts a CROSS JOIN
      (VALUES ('Frühstück ist vorbei', CURRENT_TIMESTAMP), ('Pizza läuft noch', NULL::timestamptz)) AS v (title, withdrawn_at)
    WHERE a.nickname = 'Koch';
  `);
  const cookieFor = async (nickname: string, password = 'Passwort-Test-1') =>
    (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const martina = await cookieFor('Martina');
  const koch = await cookieFor('Koch');
  const gast = await cookieFor('Gast');
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const get = (path: string, cookie?: string) => request(path, cookie ? { headers: { Cookie: cookie } } : undefined);
  const text = async (path: string, cookie: string) => (await get(path, cookie)).text();
  const entries = (html: string) => [...(html.match(/<ul class="content-list">.*?<\/ul>/s)?.[0] ?? '').matchAll(/<li>.*?<\/li>/gs)]
    .map(([entry]) => entry);

  // The old page has dropped out of the home page but stays in the list, marked only for its author.
  assert.doesNotMatch(await text('/', gast), /Alte Anreise/);
  for (const [cookie, own] of [[martina, ['Alte Anreise']], [koch, []], [gast, []]] as const) {
    const list = entries(await text('/pages/all', cookie));
    assert.equal(list.length, 11);
    assert.deepEqual(list.filter((entry) => entry.includes('Eigene Seite')).map((entry) => entry.match(/<a [^>]*>([^<]*)</)![1]), own);
  }
  assert.equal(entries(await text('/pages/all', admin)).filter((entry) => entry.includes('Eigene Seite')).length, 10);

  // The entries on the home page follow the rights of the account.
  const offers = async (cookie: string) => {
    const home = await text('/', cookie);
    return ['/pages/all', '/pages/new', '/announcements/new', '/announcements/withdrawn'].filter((path) => home.includes(`href="${path}"`));
  };
  assert.deepEqual(await offers(gast), ['/pages/all']);
  assert.deepEqual(await offers(martina), ['/pages/all', '/pages/new']);
  assert.deepEqual(await offers(koch), ['/pages/all', '/announcements/new', '/announcements/withdrawn']);

  // Withdrawn announcements: only for the announcement right (and admins), never the active ones.
  for (const cookie of [koch, admin]) {
    const response = await get('/announcements/withdrawn', cookie);
    assert.equal(response.status, 200);
    const list = entries(await response.text());
    assert.equal(list.length, 1);
    assert.match(list[0]!, /Frühstück ist vorbei/);
  }
  for (const cookie of [gast, martina]) {
    const response = await get('/announcements/withdrawn', cookie);
    assert.equal(response.status, 403);
    assert.doesNotMatch(await response.text(), /Frühstück ist vorbei/);
  }
  for (const path of ['/pages/all', '/announcements/withdrawn']) {
    const anonymous = await get(path);
    assert.equal(anonymous.status, 307);
    assert.equal(anonymous.headers.get('location'), `/?login=required&next=${encodeURIComponent(path)}#login`);
  }

  // Restoring empties the list; losing the right closes it.
  const id = await installation.sql("SELECT id FROM announcements WHERE title = 'Frühstück ist vorbei'");
  const restored = await request(`/announcements/${id}/withdraw`, {
    method: 'POST', headers: { Cookie: koch, Origin: origin }, body: new URLSearchParams({ state: 'restore' }),
  });
  assert.equal(restored.status, 303);
  assert.match(await text('/announcements/withdrawn', koch), /Keine zurückgenommenen Ankündigungen\./);
  await installation.sql("DELETE FROM group_grants WHERE action_key = 'announcements.publish'");
  assert.equal((await get('/announcements/withdrawn', koch)).status, 403);
});
