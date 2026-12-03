import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Alte /posts-Adressen leiten dauerhaft auf die Seite bzw. die Ankündigung weiter.', async (t) => {
  const { installation, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`
    INSERT INTO pages (author_id, title, body) SELECT initial_admin_id, 'Netzwerk und Strom', 'Text' FROM installation;
    INSERT INTO announcements (author_id, title, body) SELECT initial_admin_id, 'Pizza bis 19 Uhr', 'Küche' FROM installation;
  `);
  const pageId = await installation.sql('SELECT id FROM pages');
  const announcementId = await installation.sql('SELECT id FROM announcements');
  // Both kinds draw from one id space, so an old address names exactly one of them.
  assert.notEqual(pageId, announcementId);
  const admin = (await login('Admin', 'Admin-Test-123')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const open = (path: string, cookie: string | null) => request(path, { redirect: 'manual', headers: cookie ? { Cookie: cookie } : {} });

  const toPage = await open(`/posts/${pageId}`, admin);
  assert.equal(toPage.status, 308);
  assert.equal(new URL(toPage.headers.get('location')!, 'http://lantern.test').pathname, `/pages/${pageId}`);
  const toAnnouncement = await open(`/posts/${announcementId}`, admin);
  assert.equal(toAnnouncement.status, 308);
  assert.equal(new URL(toAnnouncement.headers.get('location')!, 'http://lantern.test').pathname, `/announcements/${announcementId}`);

  // The new addresses show the content; each kind only answers under its own address.
  assert.match(await (await open(`/pages/${pageId}`, admin)).text(), /Netzwerk und Strom/);
  assert.match(await (await open(`/announcements/${announcementId}`, admin)).text(), /Pizza bis 19 Uhr/);
  assert.equal((await open(`/pages/${announcementId}`, admin)).status, 404);
  assert.equal((await open(`/announcements/${pageId}`, admin)).status, 404);

  // Unknown and malformed ids are not found; without a session the visitor signs in first and learns nothing about the kind.
  assert.equal((await open('/posts/99999', admin)).status, 404);
  assert.equal((await open('/posts/abc', admin)).status, 404);
  const anonymous = await open(`/posts/${announcementId}`, null);
  assert.equal(anonymous.status, 307);
  assert.match(anonymous.headers.get('location')!, /\/\?login=required&next=%2Fposts%2F\d+#login$/);

  // A deleted page leaves its old address without a target.
  await installation.sql(`DELETE FROM pages WHERE id = ${pageId}`);
  assert.equal((await open(`/posts/${pageId}`, admin)).status, 404);
});

test('Die Freigabe heißt pages.publish; der alte Schlüssel posts.publish ist nicht mehr vergebbar.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion');
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Martina', 'Martina', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'Martina' AND g.name IN ('Teilnehmer', 'Redaktion');
  `);
  const editorsId = await installation.sql("SELECT id FROM groups WHERE name = 'Redaktion'");
  const cookieFor = async (nickname: string, password: string) => (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [admin, martina] = [await cookieFor('Admin', 'Admin-Test-123'), await cookieFor('Martina', 'Passwort-Test-1')];
  const post = (path: string, cookie: string, fields: Record<string, string>) =>
    request(path, { method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams(fields) });
  const fields = { title: 'Netzwerk und Strom', body: 'Steckdosen am Tisch.' };

  assert.equal(await installation.sql("SELECT count(*) FROM actions WHERE key = 'posts.publish'"), '0');
  assert.equal((await post(`/admin/api/groups/${editorsId}`, admin, { intent: 'grant', action: 'posts.publish' })).status, 422);
  assert.equal((await post('/pages', martina, fields)).status, 403);

  // The matrix offers the right under its new name, and granting it lets the group publish pages.
  assert.match(await (await request('/admin/permissions', { headers: { Cookie: admin } })).text(), /aria-label="Redaktion: Seiten veröffentlichen"/);
  assert.equal((await post(`/admin/api/groups/${editorsId}`, admin, { intent: 'grant', action: 'pages.publish' })).status, 200);
  assert.equal(await installation.sql(`SELECT string_agg(action_key, ',') FROM group_grants WHERE group_id = ${editorsId}`), 'pages.publish');
  assert.equal((await post('/pages', martina, fields)).status, 200);
});
