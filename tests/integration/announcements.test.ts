import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Ankündigungen und Seiten haben getrennte Rechte, und eine zurückgenommene Ankündigung verschwindet von der Startseite.', async (t) => {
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
  `);
  const cookieFor = async (nickname: string) => (await login(nickname, 'Passwort-Test-1')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [martina, koch, gast] = [await cookieFor('Martina'), await cookieFor('Koch'), await cookieFor('Gast')];
  const post = (path: string, cookie: string | null, fields: Record<string, string>, withOrigin = true) =>
    request(path, {
      method: 'POST', redirect: 'manual',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(withOrigin ? { Origin: origin } : {}) },
      body: new URLSearchParams(fields),
    });
  const home = async () => (await request('/', { headers: { Cookie: gast } })).text();
  const fields = { title: 'Pizza bis 19 Uhr bestellen', body: 'Bestellung in der Küche abgeben.' };

  // Both directions of the separation, plus anonymous and foreign-origin requests.
  assert.equal((await post('/announcements/create', null, fields)).status, 401);
  assert.equal((await post('/announcements/create', koch, fields, false)).status, 403);
  assert.equal((await post('/announcements/create', martina, fields)).status, 403);
  assert.equal((await post('/announcements/create', gast, fields)).status, 403);
  assert.equal((await post('/pages', koch, fields)).status, 403);
  assert.equal((await post('/announcements/create', koch, { title: ' ', body: 'x' })).status, 422);
  assert.equal(await installation.sql('SELECT (SELECT count(*) FROM pages) + (SELECT count(*) FROM announcements)'), '0');

  const created = await post('/announcements/create', koch, fields);
  assert.equal(created.status, 200);
  const { id } = await created.json() as { id: string };
  assert.equal(await installation.sql(`SELECT count(*) FROM announcements WHERE id = ${id}`), '1');
  assert.match(await home(), /Pizza bis 19 Uhr bestellen/);

  // The announcement group can edit and withdraw; the editor with only the page right cannot, not even through the page entry.
  const update = { title: 'Pizza bis 20 Uhr bestellen', body: 'Neu.' };
  assert.equal((await post(`/announcements/${id}/update`, martina, update)).status, 403);
  assert.equal((await post(`/pages/${id}/update`, martina, update)).status, 404);
  assert.equal((await post(`/announcements/${id}/withdraw`, martina, { state: 'withdraw' })).status, 403);
  assert.equal((await post(`/announcements/${id}/withdraw`, gast, { state: 'withdraw' })).status, 403);
  assert.equal((await post(`/announcements/${id}/withdraw`, null, { state: 'withdraw' })).status, 401);
  assert.equal((await post(`/announcements/${id}/withdraw`, koch, { state: 'nonsense' })).status, 422);
  assert.equal((await post('/announcements/99999/withdraw', koch, { state: 'withdraw' })).status, 404);
  assert.equal(await installation.sql(`SELECT withdrawn_at IS NULL FROM announcements WHERE id = ${id}`), 't');
  assert.equal((await post(`/announcements/${id}/update`, koch, update)).status, 200);
  assert.match(await home(), /Pizza bis 20 Uhr bestellen/);

  // A page is not an announcement: the announcement right neither edits nor withdraws it.
  const regular = await post('/pages', martina, { title: 'Netzwerk und Strom', body: 'Text' });
  const { id: pageId } = await regular.json() as { id: string };
  assert.equal((await post(`/pages/${pageId}/update`, koch, update)).status, 403);
  assert.equal((await post(`/announcements/${pageId}/update`, koch, update)).status, 404);
  assert.equal((await post(`/announcements/${pageId}/withdraw`, koch, { state: 'withdraw' })).status, 404);
  // A page that is not in the navigation is no important page of the home page.
  assert.doesNotMatch(await home(), /Netzwerk und Strom/);

  // Withdrawing removes it from the home page; the address still works, and it can be restored.
  assert.equal((await post(`/announcements/${id}/withdraw`, koch, { state: 'withdraw' })).status, 303);
  assert.doesNotMatch(await home(), /Pizza bis 20 Uhr bestellen/);
  const detail = await request(`/announcements/${id}`, { headers: { Cookie: gast } });
  assert.equal(detail.status, 200);
  const detailText = await detail.text();
  assert.match(detailText, /Pizza bis 20 Uhr bestellen/);
  assert.match(detailText, /Zurückgenommen/);
  assert.doesNotMatch(detailText, /Werkzeugleiste/);
  assert.match(await (await request(`/announcements/${id}`, { headers: { Cookie: koch } })).text(), /Werkzeugleiste/);
  assert.equal((await post(`/announcements/${id}/withdraw`, koch, { state: 'withdraw' })).status, 303);
  assert.equal((await post(`/announcements/${id}/withdraw`, koch, { state: 'restore' })).status, 303);
  assert.match(await home(), /Pizza bis 20 Uhr bestellen/);

  // Losing the right ends access immediately.
  await installation.sql("DELETE FROM group_grants WHERE action_key = 'announcements.publish'");
  assert.equal((await post(`/announcements/${id}/withdraw`, koch, { state: 'withdraw' })).status, 403);
});
