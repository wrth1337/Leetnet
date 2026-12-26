import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

// Anna writes pages, Mia is in "Orga", Tom is in "Orga" and "Technik", Paul is in neither.
async function setUp(t: Parameters<typeof startInstalledWebApp>[0]) {
  const app = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await app.installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion'), ('Orga'), ('Technik');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'pages.publish' FROM groups WHERE name = 'Redaktion';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Beispiel', '${hash}'), ('Mia', 'Mia', 'Beispiel', '${hash}'),
      ('Tom', 'Tom', 'Beispiel', '${hash}'), ('Paul', 'Paul', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname <> 'Admin' AND g.name = 'Teilnehmer') OR (a.nickname = 'Anna' AND g.name = 'Redaktion')
       OR (a.nickname IN ('Mia', 'Tom') AND g.name = 'Orga') OR (a.nickname = 'Tom' AND g.name = 'Technik');
  `);
  const cookieFor = async (nickname: string, password = 'Passwort-Test-1') =>
    (await app.login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const cookies = {
    admin: await cookieFor('Admin', 'Admin-Test-123'),
    anna: await cookieFor('Anna'), mia: await cookieFor('Mia'), tom: await cookieFor('Tom'), paul: await cookieFor('Paul'),
  };
  const groupId = (name: string) => app.installation.sql(`SELECT id FROM groups WHERE name = '${name}'`);
  const open = (path: string, cookie: string) => app.request(path, { redirect: 'manual', headers: { Cookie: cookie } });
  const html = async (path: string, cookie: string) => (await open(path, cookie)).text();
  const save = (path: string, cookie: string, fields: Record<string, string>, readerGroupIds: string[] = []) => {
    const body = new URLSearchParams(fields);
    for (const id of readerGroupIds) body.append('readerGroupIds', id);
    return app.request(path, { method: 'POST', headers: { Cookie: cookie, Origin: app.origin }, body });
  };
  return { ...app, cookies, groupId, open, html, save };
}

test('A restricted page is missing for the unauthorised in every place, and with it the open subpage.', async (t) => {
  const { installation, cookies, groupId, open, html, save } = await setUp(t);
  const [orga, technik] = [await groupId('Orga'), await groupId('Technik')];
  const created = await save('/pages', cookies.anna, { title: 'Geheimplan', body: 'Nur intern.', readers: 'groups' }, [orga, technik]);
  assert.equal(created.status, 200);
  const { id } = await created.json() as { id: string };
  await installation.sql(`UPDATE pages SET navigation_added_at = CURRENT_TIMESTAMP WHERE id = ${id}`);
  await installation.sql(`
    INSERT INTO pages (author_id, title, body, parent_id) SELECT id, 'Geheime Unterseite', 'Text', ${id} FROM accounts WHERE nickname = 'Anna';
  `);
  const child = await installation.sql("SELECT id FROM pages WHERE title = 'Geheime Unterseite'");

  for (const path of [`/pages/${id}`, `/pages/${child}`, `/pages/${id}/edit`, `/pages/${child}/edit`, `/posts/${id}`, `/posts/${child}`]) {
    const response = await open(path, cookies.paul);
    assert.equal(response.status, 404, path);
    assert.doesNotMatch(await response.text(), /Geheim/, path);
  }
  assert.equal((await save(`/pages/${id}/update`, cookies.paul, { title: 'x', body: 'y' })).status, 404);
  // Home page with "Important pages", the list of all pages and the sidebar of any other view.
  for (const path of ['/', '/pages/all', '/account']) assert.doesNotMatch(await html(path, cookies.paul), /Geheim/, path);

  // A member of a group, the author and an admin read both.
  for (const [name, cookie] of Object.entries({ mia: cookies.mia, anna: cookies.anna, admin: cookies.admin })) {
    assert.equal((await open(`/pages/${id}`, cookie)).status, 200, name);
    assert.equal((await open(`/pages/${child}`, cookie)).status, 200, name);
    assert.equal((await open(`/posts/${id}`, cookie)).status, 308, name);
    for (const path of ['/', '/pages/all', '/account']) assert.match(await html(path, cookie), /Geheimplan/, `${name} ${path}`);
    assert.match(await html('/account', cookie), /Geheime Unterseite/, name);
  }
  // Reading does not allow editing.
  assert.equal((await open(`/pages/${id}/edit`, cookies.mia)).status, 403);
  assert.equal((await save(`/pages/${id}/update`, cookies.mia, { title: 'x', body: 'y' })).status, 403);

  // The restricted page names its groups; the open subpage does not.
  assert.match(await html(`/pages/${id}`, cookies.mia), /aria-label="Lesbar nur für"/);
  assert.doesNotMatch(await html(`/pages/${child}`, cookies.mia), /aria-label="Lesbar nur für"/);
  assert.match(await html('/admin/pages', cookies.admin), /aria-label="Lesbar nur für"/);
  assert.match(await html('/admin/permissions', cookies.admin), /Geheimplan/);

  // Tom loses one of his two groups and keeps access through the other; then he loses that too, in the same session.
  await installation.sql(`DELETE FROM group_memberships WHERE group_id = ${orga} AND account_id = (SELECT id FROM accounts WHERE nickname = 'Tom')`);
  assert.equal((await open(`/pages/${id}`, cookies.tom)).status, 200);
  await installation.sql(`DELETE FROM group_memberships WHERE group_id = ${technik} AND account_id = (SELECT id FROM accounts WHERE nickname = 'Tom')`);
  assert.equal((await open(`/pages/${id}`, cookies.tom)).status, 404);
  assert.doesNotMatch(await html('/pages/all', cookies.tom), /Geheim/);
});

test('The author of a subpage reads it even without the parent page and does not learn its title.', async (t) => {
  const { installation, cookies, groupId, open, html } = await setUp(t);
  await installation.sql(`
    INSERT INTO pages (author_id, title, body) SELECT id, 'Geheimplan', 'Text' FROM accounts WHERE nickname = 'Anna';
    INSERT INTO page_readers (page_id, group_id) SELECT id, ${await groupId('Orga')} FROM pages;
    INSERT INTO pages (author_id, title, body, parent_id)
    SELECT a.id, 'Pauls Beitrag', 'Text', p.id FROM accounts a, pages p WHERE a.nickname = 'Paul';
  `);
  const child = await installation.sql("SELECT id FROM pages WHERE title = 'Pauls Beitrag'");
  assert.equal((await open(`/pages/${child}`, cookies.paul)).status, 200);
  assert.doesNotMatch(await html(`/pages/${child}`, cookies.paul), /Geheimplan/);
});

test('"Readable by" is checked and saved, stays without a value and ends with the last group.', async (t) => {
  const { installation, cookies, groupId, open, save } = await setUp(t);
  const orga = await groupId('Orga');
  const created = await save('/pages', cookies.anna, { title: 'Plan', body: 'Text' });
  const { id } = await created.json() as { id: string };
  const readers = () => installation.sql(`SELECT string_agg(group_id::text, ',') FROM page_readers WHERE page_id = ${id}`);
  const update = async (fields: Record<string, string>, ids: string[] = [], cookie = cookies.anna) => {
    const version = await installation.sql(`SELECT version FROM pages WHERE id = ${id}`);
    return save(`/pages/${id}/update`, cookie, { version, title: 'Plan', body: 'Text', ...fields }, ids);
  };
  assert.equal(await readers(), '');
  assert.equal((await open(`/pages/${id}`, cookies.paul)).status, 200);

  assert.equal((await update({ readers: 'groups' }, [orga], cookies.paul)).status, 403);
  assert.equal((await update({ readers: 'groups' })).status, 422);
  assert.equal((await update({ readers: 'nobody' })).status, 422);
  // An unknown group stores nothing, not even the new title.
  assert.equal((await update({ title: 'Neu', readers: 'groups' }, [orga, '99999'])).status, 422);
  assert.equal(await installation.sql(`SELECT title FROM pages WHERE id = ${id}`), 'Plan');
  assert.equal(await readers(), '');
  assert.equal((await save('/pages', cookies.anna, { title: 'Zweite', body: 'Text', readers: 'groups' }, ['99999'])).status, 422);
  assert.equal(await installation.sql('SELECT count(*) FROM pages'), '1');

  assert.equal((await update({ readers: 'groups' }, [orga, orga])).status, 200);
  assert.equal(await readers(), orga);
  assert.equal((await open(`/pages/${id}`, cookies.paul)).status, 404);
  assert.equal((await update({})).status, 200);
  assert.equal(await readers(), orga);
  assert.equal((await update({ readers: 'all' })).status, 200);
  assert.equal(await readers(), '');

  assert.equal((await update({ readers: 'groups' }, [orga])).status, 200);
  assert.equal((await save(`/admin/api/groups/${orga}`, cookies.admin, { intent: 'delete' })).status, 200);
  assert.equal(await readers(), '');
  assert.equal((await open(`/pages/${id}`, cookies.paul)).status, 200);
});

test('Saving while a chosen group is being deleted waits instead of deadlocking with the deletion.', async (t) => {
  const { installation, cookies, groupId, save } = await setUp(t);
  const [orga, technik] = [await groupId('Orga'), await groupId('Technik')];
  const created = await save('/pages', cookies.anna, { title: 'Plan', body: 'Text', readers: 'groups' }, [orga, technik]);
  const { id } = await created.json() as { id: string };
  // Takes the locks of a group deletion in its order, with a pause in between for the save to arrive.
  const deletion = installation.sql(`
    BEGIN;
    SELECT 1 FROM groups WHERE id = ${technik} FOR UPDATE;
    SELECT pg_sleep(4);
    DELETE FROM page_readers WHERE group_id = ${technik};
    COMMIT;
  `);
  while (await installation.sql("SELECT count(*) FROM pg_stat_activity WHERE wait_event = 'PgSleep'") === '0') {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const saved = save(`/pages/${id}/update`, cookies.anna, { version: '1', title: 'Neu', body: 'Text', readers: 'groups' }, [technik]);
  await deletion;
  assert.equal((await saved).status, 200);
});
