import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Pages are saved only with permission and edited only by the author.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'pages.publish' FROM groups WHERE name = 'Redaktion';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Martina', 'Martina', 'Beispiel', '${hash}'), ('Oskar', 'Oskar', 'Beispiel', '${hash}'), ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname IN ('Martina', 'Oskar') AND g.name IN ('Teilnehmer', 'Redaktion')) OR (a.nickname = 'Gast' AND g.name = 'Teilnehmer');
  `);
  const cookieFor = async (nickname: string) => (await login(nickname, 'Passwort-Test-1')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [martina, oskar, gast] = [await cookieFor('Martina'), await cookieFor('Oskar'), await cookieFor('Gast')];
  const post = (path: string, cookie: string | null, fields: Record<string, string>, withOrigin = true) =>
    request(path, {
      method: 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(withOrigin ? { Origin: origin } : {}) },
      body: new URLSearchParams(fields),
    });
  const fields = { title: 'Netzwerk und Strom', body: 'Steckdosen am Tisch.' };

  // Rejected at the save entry point: anonymous, foreign origin, no publish right.
  assert.equal((await post('/pages', null, fields)).status, 401);
  assert.equal((await post('/pages', martina, fields, false)).status, 403);
  assert.equal((await post('/pages', gast, fields)).status, 403);
  assert.equal(await installation.sql('SELECT count(*) FROM pages'), '0');

  // Invalid input is refused without storing anything.
  assert.equal((await post('/pages', martina, { title: '  ', body: 'x' })).status, 422);
  assert.equal(await installation.sql('SELECT count(*) FROM pages'), '0');

  const created = await post('/pages', martina, fields);
  assert.equal(created.status, 200);
  const { id } = await created.json() as { id: string };
  assert.equal(await installation.sql(`SELECT a.nickname || ':' || p.title FROM pages p JOIN accounts a ON a.id = p.author_id WHERE p.id = ${id}`),
    'Martina:Netzwerk und Strom');

  // Another editor and a participant without the right cannot change it; the author can.
  const update = { title: 'Netzwerk, Strom', body: 'Neu.' };
  assert.equal((await post(`/pages/${id}/update`, oskar, update)).status, 403);
  assert.equal((await post(`/pages/${id}/update`, gast, update)).status, 403);
  assert.equal((await post(`/pages/${id}/update`, null, update)).status, 401);
  assert.equal((await post('/pages/99999/update', martina, update)).status, 404);
  assert.equal(await installation.sql(`SELECT title FROM pages WHERE id = ${id}`), 'Netzwerk und Strom');
  assert.equal((await post(`/pages/${id}/update`, martina, { ...update, version: '1' })).status, 200);
  assert.equal(await installation.sql(`SELECT title FROM pages WHERE id = ${id}`), 'Netzwerk, Strom');

  // Losing the right also ends editing one's own page.
  await installation.sql("DELETE FROM group_grants WHERE action_key = 'pages.publish'");
  const revoked = await cookieFor('Martina');
  assert.equal((await post(`/pages/${id}/update`, revoked, update)).status, 403);
});

test('Only admins change the navigation, and pages require a sign-in.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id) SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Gast' AND g.name = 'Teilnehmer';
    INSERT INTO pages (author_id, title, body) SELECT id, 'Netzwerk und Strom', 'Text' FROM accounts WHERE nickname = 'Admin';
  `);
  const id = await installation.sql('SELECT id FROM pages');
  const cookieFor = async (nickname: string, password: string) => (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [admin, gast] = [await cookieFor('Admin', 'Admin-Test-123'), await cookieFor('Gast', 'Passwort-Test-1')];
  const toggle = (cookie: string | null, navigation: string, pageId = id, withOrigin = true) =>
    request(`/admin/api/pages/${pageId}`, {
      method: 'POST', redirect: 'manual',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(withOrigin ? { Origin: origin } : {}) },
      body: new URLSearchParams({ navigation }),
    });
  const inNavigation = () => installation.sql(`SELECT navigation_added_at IS NOT NULL FROM pages WHERE id = ${id}`);

  assert.equal((await toggle(null, 'add')).status, 401);
  assert.equal((await toggle(gast, 'add')).status, 403);
  assert.equal((await toggle(admin, 'add', id, false)).status, 403);
  assert.equal((await toggle(admin, 'nonsense')).status, 422);
  assert.equal((await toggle(admin, 'add', '99999')).status, 404);
  assert.equal(await inNavigation(), 'f');

  assert.equal((await toggle(admin, 'add')).status, 303);
  assert.equal(await inNavigation(), 't');
  const addedAt = await installation.sql(`SELECT navigation_added_at FROM pages WHERE id = ${id}`);
  assert.equal((await toggle(admin, 'add')).status, 303);
  assert.equal(await installation.sql(`SELECT navigation_added_at FROM pages WHERE id = ${id}`), addedAt);
  assert.equal((await toggle(gast, 'remove')).status, 403);
  assert.equal(await inNavigation(), 't');
  assert.equal((await toggle(admin, 'remove')).status, 303);
  assert.equal(await inNavigation(), 'f');

  // The page needs a session and must exist.
  const page = (path: string, cookie: string | null) => request(path, { redirect: 'manual', headers: cookie ? { Cookie: cookie } : {} });
  assert.equal((await page(`/pages/${id}`, null)).status, 307);
  const shown = await page(`/pages/${id}`, gast);
  assert.equal(shown.status, 200);
  assert.match(await shown.text(), /Netzwerk und Strom/);
  assert.equal((await page('/pages/99999', gast)).status, 404);
});

test("Admins edit and delete others' pages, non-admins do not; deleting removes the menu entry.", async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'pages.publish' FROM groups WHERE name = 'Redaktion';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Martina', 'Martina', 'Beispiel', '${hash}'), ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname = 'Martina' AND g.name IN ('Teilnehmer', 'Redaktion')) OR (a.nickname = 'Gast' AND g.name = 'Teilnehmer');
    INSERT INTO pages (author_id, title, body, navigation_added_at)
    SELECT id, 'Netzwerk und Strom', 'Text', CURRENT_TIMESTAMP FROM accounts WHERE nickname = 'Martina';
    INSERT INTO announcements (author_id, title, body) SELECT id, 'Pizza', 'Bis 19 Uhr' FROM accounts WHERE nickname = 'Martina';
  `);
  const id = await installation.sql('SELECT id FROM pages');
  const announcementId = await installation.sql('SELECT id FROM announcements');
  const cookieFor = async (nickname: string, password: string) => (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [admin, martina, gast] = [await cookieFor('Admin', 'Admin-Test-123'), await cookieFor('Martina', 'Passwort-Test-1'), await cookieFor('Gast', 'Passwort-Test-1')];
  const post = (path: string, cookie: string | null, fields: Record<string, string>, withOrigin = true) =>
    request(path, {
      method: 'POST', redirect: 'manual',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(withOrigin ? { Origin: origin } : {}) },
      body: new URLSearchParams(fields),
    });
  const remove = (cookie: string | null, pageId = id, withOrigin = true) => post(`/admin/api/pages/${pageId}`, cookie, { intent: 'delete' }, withOrigin);
  const count = () => installation.sql('SELECT (SELECT count(*) FROM pages) + (SELECT count(*) FROM announcements)');

  // An admin edits a page of someone else through the shared save entry point.
  assert.equal((await post(`/pages/${id}/update`, admin, { title: 'Netzwerk, Strom', body: 'Vom Admin.', version: '1' })).status, 200);
  assert.equal(await installation.sql(`SELECT title || ':' || body FROM pages WHERE id = ${id}`), 'Netzwerk, Strom:Vom Admin.');
  assert.equal((await post(`/pages/${id}/update`, gast, { title: 'x', body: 'x' })).status, 403);

  // Deleting is refused for anonymous, foreign origin, participants and even the author with the publish right.
  assert.equal((await remove(null)).status, 401);
  assert.equal((await remove(admin, id, false)).status, 403);
  assert.equal((await remove(gast)).status, 403);
  assert.equal((await remove(martina)).status, 403);
  assert.equal(await count(), '2');

  // The announcement is not removed through this entry point, and unknown pages are reported.
  assert.equal((await remove(admin, announcementId)).status, 404);
  assert.equal((await remove(admin, '99999')).status, 404);
  assert.equal(await count(), '2');

  // The admin deletes the page; the menu entry (a column of the page) is gone with it.
  const deleted = await remove(admin);
  assert.equal(deleted.status, 200);
  assert.equal(await installation.sql(`SELECT count(*) FROM pages WHERE id = ${id}`), '0');
  assert.equal(await installation.sql('SELECT count(*) FROM pages WHERE navigation_added_at IS NOT NULL'), '0');
  assert.equal((await remove(admin)).status, 404);

  // Admin editor pages: reachable for admins, closed for participants and editors.
  const page = (path: string, cookie: string) => request(path, { redirect: 'manual', headers: { Cookie: cookie } });
  assert.equal((await page('/admin/pages/new', admin)).status, 200);
  assert.equal((await page('/admin/pages/new', gast)).status, 403);
  assert.equal((await page('/admin/pages/new', martina)).status, 403);
  assert.equal((await page(`/admin/pages/${announcementId}/edit`, admin)).status, 404);
  const other = await post('/pages', martina, { title: 'Neu', body: 'Text' });
  const { id: otherId } = await other.json() as { id: string };
  assert.equal((await page(`/admin/pages/${otherId}/edit`, admin)).status, 200);
  assert.equal((await page(`/admin/pages/${otherId}/edit`, gast)).status, 403);
  assert.equal((await page(`/admin/pages/${otherId}/edit`, martina)).status, 403);
});

test('A save of an outdated version is refused with the stored page and overwrites nothing.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'pages.publish' FROM groups WHERE name = 'Redaktion';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Martina', 'Martina', 'Beispiel', '${hash}'), ('Oskar', 'Oskar', 'Beispiel', '${hash}'), ('Nova', 'Nova', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname IN ('Martina', 'Oskar') AND g.name IN ('Teilnehmer', 'Redaktion'))
      OR (a.nickname = 'Nova' AND g.id IN (SELECT admin_group_id FROM installation));
  `);
  const cookieFor = async (nickname: string) => (await login(nickname, 'Passwort-Test-1')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [martina, oskar, nova] = [await cookieFor('Martina'), await cookieFor('Oskar'), await cookieFor('Nova')];
  const post = (path: string, cookie: string, fields: Record<string, string>) =>
    request(path, { method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams(fields) });

  const created = await post('/pages', martina, { title: 'Hausordnung', body: 'Alt.' });
  const { id, version } = await created.json() as { id: string; version: number };
  assert.equal(version, 1);
  const update = (cookie: string, fields: Record<string, string>) => post(`/pages/${id}/update`, cookie, fields);
  const stored = () => installation.sql(`SELECT concat_ws('|', title, body, version,
      (SELECT nickname FROM accounts WHERE id = updated_by), (SELECT count(*) FROM page_readers WHERE page_id = pages.id))
    FROM pages WHERE id = ${id}`);

  // Both open version 1; the admin saves first.
  const first = await update(nova, { version: '1', title: 'Hausordnung', body: 'Von Nova.' });
  assert.deepEqual(await first.json(), { id, version: 2 });
  const second = await update(martina, { version: '1', title: 'Meine', body: 'Von Martina.', readers: 'groups',
    readerGroupIds: await installation.sql("SELECT id FROM groups WHERE name = 'Redaktion'") });
  assert.equal(second.status, 409);
  const conflict = await second.json() as {
    reason: string; version: number; changedBy: string; changedAt: string;
    current: { title: string; body: string; readers: { selected: string[] }; hierarchy: unknown };
  };
  assert.equal(conflict.reason, 'version-conflict');
  assert.equal(conflict.version, 2);
  assert.equal(conflict.changedBy, 'Nova');
  assert.ok(Date.now() - Date.parse(conflict.changedAt) < 60_000);
  assert.equal(conflict.current.body, 'Von Nova.');
  assert.deepEqual(conflict.current.readers.selected, []);
  // The parent choice is only for those who may assign it.
  assert.equal(conflict.current.hierarchy, null);
  assert.equal(await stored(), 'Hausordnung|Von Nova.|2|Nova|0');

  // Without a version nothing is written either.
  assert.equal((await update(martina, { title: 'Blind', body: 'Blind.' })).status, 422);
  assert.equal(await stored(), 'Hausordnung|Von Nova.|2|Nova|0');

  // Who may not edit learns nothing about the stored page, however old the version.
  const foreign = await update(oskar, { version: '1', title: 'x', body: 'x' });
  assert.equal(foreign.status, 403);
  assert.doesNotMatch(await foreign.text(), /Von Nova/);

  // On top of the shown version the save goes through.
  assert.equal((await update(martina, { version: '2', title: 'Meine', body: 'Von Martina.' })).status, 200);
  assert.equal(await stored(), 'Meine|Von Martina.|3|Martina|0');

  // Two saves at the same moment: exactly one is stored.
  const both = await Promise.all([
    update(martina, { version: '3', title: 'A', body: 'A.' }), update(nova, { version: '3', title: 'B', body: 'B.' }),
  ]);
  assert.deepEqual(both.map((response) => response.status).sort(), [200, 409]);
  assert.match(await stored(), /^(A\|A\.\|4\|Martina|B\|B\.\|4\|Nova)\|0$/);

  // An account that only saved pages can still be deleted; the page forgets who it was.
  await installation.sql(`UPDATE pages SET updated_by = (SELECT id FROM accounts WHERE nickname = 'Oskar') WHERE id = ${id};
    DELETE FROM group_memberships WHERE account_id = (SELECT id FROM accounts WHERE nickname = 'Oskar');
    DELETE FROM sessions WHERE account_id = (SELECT id FROM accounts WHERE nickname = 'Oskar');
    DELETE FROM accounts WHERE nickname = 'Oskar'`);
  assert.equal(await installation.sql(`SELECT updated_by IS NULL FROM pages WHERE id = ${id}`), 't');
});
