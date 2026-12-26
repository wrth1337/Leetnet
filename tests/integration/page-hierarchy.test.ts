import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Subpages form exactly one level; admins sort, and deleting turns subpages into standalone pages.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'pages.publish' FROM groups WHERE name = 'Redaktion';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Martina', 'Martina', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'Martina' AND g.name IN ('Teilnehmer', 'Redaktion');
  `);
  const cookieFor = async (nickname: string, password: string) => (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [admin, martina] = [await cookieFor('Admin', 'Admin-Test-123'), await cookieFor('Martina', 'Passwort-Test-1')];
  const post = (path: string, cookie: string, fields: Record<string, string>) =>
    request(path, { method: 'POST', redirect: 'manual', headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams(fields) });
  const create = async (title: string, parentId?: string, cookie = admin) => {
    const response = await post('/pages', cookie, { title, body: 'Text', ...(parentId === undefined ? {} : { parentId }) });
    assert.equal(response.status, 200, title);
    return (await response.json() as { id: string }).id;
  };
  // Saves on top of the stored version, as an editor opened just now would.
  const save = async (pageId: string, cookie: string, fields: Record<string, string>) =>
    post(`/pages/${pageId}/update`, cookie, { version: await installation.sql(`SELECT version FROM pages WHERE id = ${pageId}`) || '1', ...fields });
  const assign = (pageId: string, parentId: string, cookie = admin, title = 'Titel') =>
    save(pageId, cookie, { title, body: 'Text', parentId });
  const parentOf = (pageId: string) => installation.sql(`SELECT coalesce(parent_id::text, '-') FROM pages WHERE id = ${pageId}`);
  const act = (pageId: string, fields: Record<string, string>, cookie = admin) => post(`/admin/api/pages/${pageId}`, cookie, fields);
  const order = (where: string) => installation.sql(`SELECT string_agg(title, ',' ORDER BY position, id) FROM pages WHERE ${where}`);

  const network = await create('Netzwerk');
  const lan = await create('LAN', network);
  const wlan = await create('WLAN', network);
  const food = await create('Essen');
  assert.equal(await parentOf(lan), network);

  // Second level, self assignment, a parent with subpages and unknown pages are refused without a change.
  assert.equal((await post('/pages', admin, { title: 'Kabel', body: 'Text', parentId: lan })).status, 422);
  assert.equal((await assign(food, lan)).status, 422);
  assert.equal((await assign(food, food)).status, 422);
  assert.equal((await assign(network, food)).status, 422);
  assert.equal((await assign(food, '99999')).status, 422);
  assert.equal(await installation.sql('SELECT count(*) FROM pages'), '4');
  assert.equal(await parentOf(food), '-');
  assert.equal(await parentOf(network), '-');

  // Only admins assign pages; an author's ordinary save keeps the assignment.
  assert.equal((await post('/pages', martina, { title: 'Neu', body: 'Text', parentId: network })).status, 403);
  const own = await create('Eigene', undefined, martina);
  assert.equal((await assign(own, network, martina)).status, 403);
  assert.equal((await assign(own, network)).status, 200);
  assert.equal((await save(own, martina, { title: 'Eigene neu', body: 'Text' })).status, 200);
  assert.equal(await parentOf(own), network);
  assert.equal((await assign(own, '')).status, 200);
  assert.equal(await parentOf(own), '-');

  // Menu entries: subpages cannot be added; a menu page that becomes a subpage loses its entry.
  assert.equal((await act(lan, { navigation: 'add' })).status, 422);
  assert.equal((await act(network, { navigation: 'add' })).status, 303);
  assert.equal((await act(food, { navigation: 'add' })).status, 303);
  assert.equal((await act(own, { navigation: 'add' })).status, 303);
  assert.equal((await assign(own, food, admin, 'Eigene')).status, 200);
  assert.equal(await installation.sql(`SELECT navigation_added_at IS NULL FROM pages WHERE id = ${own}`), 't');

  // Reordering menu entries and subpages; the ends stay, others are refused.
  const menu = 'navigation_added_at IS NOT NULL';
  const subpages = `parent_id = ${network}`;
  assert.equal(await order(menu), 'Netzwerk,Essen');
  assert.equal((await act(food, { move: 'up' }, martina)).status, 403);
  assert.equal((await act(food, { move: 'up' })).status, 303);
  assert.equal(await order(menu), 'Essen,Netzwerk');
  assert.equal((await act(food, { move: 'up' })).status, 303);
  assert.equal(await order(menu), 'Essen,Netzwerk');
  assert.equal((await act(food, { move: 'down' })).status, 303);
  assert.equal(await order(menu), 'Netzwerk,Essen');
  assert.equal(await order(subpages), 'LAN,WLAN');
  assert.equal((await act(wlan, { move: 'up' })).status, 303);
  assert.equal(await order(subpages), 'WLAN,LAN');
  assert.equal(await order(menu), 'Netzwerk,Essen');
  assert.equal((await act('99999', { move: 'up' })).status, 404);
  assert.equal((await act(lan, { move: 'sideways' })).status, 422);

  // The menu lists each parent first and then its subpages in the chosen order.
  const html = await (await request(`/pages/${lan}`, { headers: { Cookie: martina } })).text();
  const navigation = html.slice(html.indexOf('aria-label="Hauptnavigation"'), html.indexOf('</nav>', html.indexOf('aria-label="Hauptnavigation"')));
  const links = [...navigation.matchAll(/href="\/pages\/(\d+)"/g)].map((match) => match[1]);
  assert.deepEqual(links, [network, wlan, lan, food, own]);
  assert.match(html, /aria-label="Brotkrumenpfad"/);

  // Two assignments at the same time never end in two levels.
  for (let round = 0; round < 5; round += 1) {
    const [a, b, c] = [await create(`A${round}`), await create(`B${round}`), await create(`C${round}`)];
    const statuses = (await Promise.all([assign(a, b), assign(b, c)])).map((response) => response.status);
    assert.equal(statuses.filter((status) => status === 200).length, 1, `round ${round}: ${statuses}`);
    assert.ok(statuses.every((status) => [200, 409, 422].includes(status)), `round ${round}: ${statuses}`);
  }
  assert.equal(await installation.sql('SELECT count(*) FROM pages c JOIN pages p ON p.id = c.parent_id WHERE p.parent_id IS NOT NULL'), '0');

  // Deleting the parent keeps its subpages as pages of their own without a menu entry.
  assert.equal((await act(network, { intent: 'delete' })).status, 200);
  assert.equal(await installation.sql(`SELECT string_agg(title || ':' || (parent_id IS NULL) || ':' || (navigation_added_at IS NULL), ',' ORDER BY id) FROM pages WHERE id IN (${lan}, ${wlan})`),
    'LAN:true:true,WLAN:true:true');
});
