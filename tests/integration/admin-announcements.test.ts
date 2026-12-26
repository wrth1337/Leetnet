import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('The announcement administration is reserved for admins: publish again, delete, refusal for kitchen and participants.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Küche');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'announcements.publish' FROM groups WHERE name = 'Küche';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Koch', 'Kai', 'Beispiel', '${hash}'), ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname = 'Koch' AND g.name = 'Küche') OR (a.nickname = 'Gast' AND g.name = 'Teilnehmer');
    INSERT INTO announcements (author_id, title, body) SELECT id, 'Pizza bis 19 Uhr', 'Küche' FROM accounts WHERE nickname = 'Koch';
    INSERT INTO pages (author_id, title, body) SELECT id, 'Netzwerk und Strom', 'Text' FROM accounts WHERE nickname = 'Koch';
  `);
  const id = await installation.sql('SELECT id FROM announcements');
  const pageId = await installation.sql('SELECT id FROM pages');
  const cookieFor = async (nickname: string, password: string) => (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [admin, koch, gast] = [await cookieFor('Admin', 'Admin-Test-123'), await cookieFor('Koch', 'Passwort-Test-1'), await cookieFor('Gast', 'Passwort-Test-1')];
  const post = (path: string, cookie: string | null, fields: Record<string, string>, withOrigin = true) =>
    request(path, {
      method: 'POST', redirect: 'manual',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(withOrigin ? { Origin: origin } : {}) },
      body: new URLSearchParams(fields),
    });
  const change = (cookie: string | null, intent: string, targetId = id, withOrigin = true) => post(`/admin/api/announcements/${targetId}`, cookie, { intent }, withOrigin);
  const page = (path: string, cookie: string) => request(path, { redirect: 'manual', headers: { Cookie: cookie } });
  const home = async () => (await request('/', { headers: { Cookie: gast } })).text();
  const withdrawnAt = () => installation.sql(`SELECT withdrawn_at IS NOT NULL FROM announcements WHERE id = ${id}`);

  assert.match(await home(), /Pizza bis 19 Uhr/);

  // Everything on the admin entry is closed for anonymous, foreign origin, participants and the announcement group.
  assert.equal((await change(null, 'withdraw')).status, 401);
  assert.equal((await change(admin, 'withdraw', id, false)).status, 403);
  for (const cookie of [gast, koch]) {
    for (const intent of ['withdraw', 'restore', 'delete']) assert.equal((await change(cookie, intent)).status, 403, intent);
  }
  assert.equal(await withdrawnAt(), 'f');
  assert.equal(await installation.sql('SELECT (SELECT count(*) FROM pages) + (SELECT count(*) FROM announcements)'), '2');

  // Admins withdraw and publish again; the announcement reappears on the home page.
  const withdrawn = await change(admin, 'withdraw');
  assert.equal(withdrawn.status, 303);
  assert.equal(withdrawn.headers.get('location'), '/admin/announcements?change=saved#admin-announcements-active');
  assert.equal(await withdrawnAt(), 't');
  assert.doesNotMatch(await home(), /Pizza bis 19 Uhr/);
  const list = await (await request('/admin/announcements', { headers: { Cookie: admin } })).text();
  assert.match(list, /Zurückgenommen/);
  // The actions of a row are built when its menu opens; the browser test opens it and finds "Publish again".
  assert.match(list, /aria-label="Aktionen: Pizza bis 19 Uhr/);
  assert.equal((await change(admin, 'restore')).status, 303);
  assert.equal(await withdrawnAt(), 'f');
  assert.match(await home(), /Pizza bis 19 Uhr/);

  // Invalid requests, unknown announcements and pages are reported instead of changed.
  assert.equal((await change(admin, 'nonsense')).status, 422);
  assert.equal((await change(admin, 'withdraw', '99999')).status, 404);
  assert.equal((await change(admin, 'withdraw', pageId)).status, 404);
  assert.equal((await change(admin, 'delete', pageId)).status, 404);
  assert.equal(await installation.sql('SELECT (SELECT count(*) FROM pages) + (SELECT count(*) FROM announcements)'), '2');

  // Pages: the admin views are closed for participants and the announcement group, whose own entry keeps working.
  assert.equal((await page('/admin/announcements', admin)).status, 200);
  assert.equal((await page('/admin/announcements/new', admin)).status, 200);
  assert.equal((await page(`/admin/announcements/${id}/edit`, admin)).status, 200);
  const missing = await page(`/admin/announcements/${pageId}/edit`, admin);
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /<title>Nicht gefunden – Leetnet<\/title>/);
  for (const path of ['/admin/announcements', '/admin/announcements/new', `/admin/announcements/${id}/edit`]) {
    assert.equal((await page(path, gast)).status, 403, path);
    assert.equal((await page(path, koch)).status, 403, path);
  }
  assert.equal((await page('/announcements/new', koch)).status, 200);
  assert.match(await (await page(`/announcements/${id}/edit`, koch)).text(), /Ankündigung bearbeiten/);

  // An admin edits through the shared save entry; the announcement group may still do so, participants may not.
  assert.equal((await post(`/announcements/${id}/update`, admin, { version: '1', title: 'Pizza bis 20 Uhr', body: 'Neu.' })).status, 200);
  assert.equal((await post(`/announcements/${id}/update`, gast, { title: 'x', body: 'x' })).status, 403);

  // Deleting removes the row; a second attempt reports it as gone.
  const deleted = await change(admin, 'delete');
  assert.equal(deleted.status, 200);
  assert.equal(await installation.sql(`SELECT count(*) FROM announcements WHERE id = ${id}`), '0');
  assert.equal(await installation.sql('SELECT (SELECT count(*) FROM pages) + (SELECT count(*) FROM announcements)'), '1');
  assert.doesNotMatch(await home(), /Pizza bis 20 Uhr/);
  assert.equal((await change(admin, 'delete')).status, 404);
});
