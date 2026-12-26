import assert from 'node:assert/strict';
import { chmod, cp, mkdtemp, rm } from 'node:fs/promises';
import { test, type TestContext } from 'node:test';
import { io } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { isolatedInstallation, root } from '../fixtures/installation';
import { startInstalledWebApp } from '../fixtures/web-app';

// Kim (Küche) and Karl (Küche) write announcements, Mia is in "Orga", Tom is in "Orga" and "Technik", Paul is in
// neither of those two.
async function setUp(t: Parameters<typeof startInstalledWebApp>[0]) {
  const app = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await app.installation.sql(`
    INSERT INTO groups (name) VALUES ('Küche'), ('Orga'), ('Technik');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'announcements.publish' FROM groups WHERE name = 'Küche';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Kim', 'Kim', 'Beispiel', '${hash}'), ('Karl', 'Karl', 'Beispiel', '${hash}'), ('Mia', 'Mia', 'Beispiel', '${hash}'),
      ('Tom', 'Tom', 'Beispiel', '${hash}'), ('Paul', 'Paul', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname <> 'Admin' AND g.name = 'Teilnehmer') OR (a.nickname IN ('Kim', 'Karl') AND g.name = 'Küche')
       OR (a.nickname IN ('Mia', 'Tom') AND g.name = 'Orga') OR (a.nickname = 'Tom' AND g.name = 'Technik');
  `);
  const cookieFor = async (nickname: string, password = 'Passwort-Test-1') =>
    (await app.login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const cookies = {
    admin: await cookieFor('Admin', 'Admin-Test-123'), kim: await cookieFor('Kim'), karl: await cookieFor('Karl'),
    mia: await cookieFor('Mia'), tom: await cookieFor('Tom'), paul: await cookieFor('Paul'),
  };
  const groupId = (name: string) => app.installation.sql(`SELECT id FROM groups WHERE name = '${name}'`);
  const open = (path: string, cookie: string) => app.request(path, { redirect: 'manual', headers: { Cookie: cookie } });
  const html = async (path: string, cookie: string) => (await open(path, cookie)).text();
  const save = (path: string, cookie: string, fields: Record<string, string>, groupIds: string[] = []) => {
    const body = new URLSearchParams(fields);
    for (const id of groupIds) body.append('readerGroupIds', id);
    return app.request(path, { method: 'POST', headers: { Cookie: cookie, Origin: app.origin }, body });
  };
  const publish = async (title: string, groupIds: string[]) => {
    const fields = { title, body: `Text zu ${title}`, ...(groupIds.length ? { readers: 'groups' } : {}) };
    const response = await save('/announcements/create', cookies.kim, fields, groupIds);
    assert.equal(response.status, 200);
    return (await response.json() as { id: string }).id;
  };
  // The titles in the bell, new and earlier ones.
  const bell = async (cookie: string) => {
    const { fresh, earlier } = await (await open('/notifications', cookie)).json() as Record<'fresh' | 'earlier', { title?: string }[]>;
    return [...fresh, ...earlier].map((entry) => entry.title);
  };
  const markRead = (id: string, cookie: string) => app.request('/notifications/read', {
    method: 'POST', headers: { Cookie: cookie, Origin: app.origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ entries: [{ kind: 'announcement', id }] }),
  });
  return { ...app, cookies, groupId, open, html, save, publish, bell, markRead };
}

// Connects like an open tab; each call of the result waits for the next `chat:rooms` signal.
async function roomSignals(t: TestContext, origin: string, cookie: string) {
  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
  t.after(() => socket.disconnect());
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return () => new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No chat:rooms event arrived.')), 5_000);
    socket.once('chat:rooms', () => { clearTimeout(timer); resolve(); });
  });
}

test('An announcement for groups is missing for everyone else in every place.', async (t) => {
  const { installation, cookies, groupId, open, html, save, publish, bell, markRead } = await setUp(t);
  const id = await publish('Geheimtreffen', [await groupId('Orga')]);
  const commented = await save(`/announcements/${id}/comments`, cookies.mia, { body: 'Geheimer Kommentar' });
  assert.equal(commented.status, 200);
  const comment = await installation.sql('SELECT id FROM announcement_comments');

  for (const path of [`/announcements/${id}`, `/posts/${id}`]) {
    const response = await open(path, cookies.paul);
    assert.equal(response.status, 404, path);
    assert.doesNotMatch(await response.text(), /Geheim/, path);
  }
  for (const path of ['/', '/announcements', '/announcements/list', '/account']) {
    assert.doesNotMatch(await html(path, cookies.paul), /Geheim/, path);
  }
  assert.deepEqual(await bell(cookies.paul), []);
  assert.equal((await save(`/announcements/${id}/comments`, cookies.paul, { body: 'Hallo' })).status, 404);
  assert.equal((await save(`/announcements/${id}/comments/${comment}/delete`, cookies.paul, {})).status, 404);
  assert.equal((await markRead(id, cookies.paul)).status, 200);
  assert.equal(await installation.sql('SELECT count(*) FROM announcement_reads'), '0');

  // Karl may edit announcements in general, but not one he cannot see.
  const edit = await open(`/announcements/${id}/edit`, cookies.karl);
  assert.equal(edit.status, 404);
  assert.doesNotMatch(await edit.text(), /Geheim/);
  assert.equal((await save(`/announcements/${id}/update`, cookies.karl, { title: 'x', body: 'y' })).status, 404);
  assert.equal((await save(`/announcements/${id}/withdraw`, cookies.karl, { state: 'withdraw' })).status, 404);
  assert.equal((await save(`/announcements/${id}/comments/${comment}/delete`, cookies.karl, {})).status, 404);
  assert.equal(await installation.sql(`SELECT title || ' ' || (withdrawn_at IS NULL) FROM announcements`), 'Geheimtreffen true');

  // A member, the author and an admin see it, with its group.
  for (const [name, cookie] of Object.entries({ mia: cookies.mia, kim: cookies.kim, admin: cookies.admin })) {
    assert.equal((await open(`/announcements/${id}`, cookie)).status, 200, name);
    assert.equal((await open(`/posts/${id}`, cookie)).status, 308, name);
    for (const path of ['/', '/announcements', '/announcements/list']) assert.match(await html(path, cookie), /Geheimtreffen/, `${name} ${path}`);
    assert.match(await html(`/announcements/${id}`, cookie), /aria-label="Sichtbar für"[\s\S]*?Orga/, name);
  }
  assert.match(await html('/admin/announcements', cookies.admin), /aria-label="Sichtbar für"/);
  // Only recipients are notified: not the author, and not an admin outside the group.
  assert.deepEqual(await bell(cookies.mia), ['Geheimtreffen']);
  assert.deepEqual(await bell(cookies.kim), []);
  assert.deepEqual(await bell(cookies.admin), []);

  // Withdrawn, it is listed only for those who may see it.
  assert.equal((await save(`/announcements/${id}/withdraw`, cookies.kim, { state: 'withdraw' })).status, 303);
  assert.doesNotMatch(await html('/announcements/withdrawn', cookies.karl), /Geheim/);
  assert.match(await html('/announcements/withdrawn', cookies.kim), /Geheimtreffen/);
});

test('Whoever leaves the last recipient group loses the announcement and open notification at once.', async (t) => {
  const { installation, origin, cookies, groupId, open, html, save, publish, bell } = await setUp(t);
  const [orga, technik] = [await groupId('Orga'), await groupId('Technik')];
  const id = await publish('Aufbauplan', [orga, technik]);
  const tom = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Tom'");
  const signal = await roomSignals(t, origin, cookies.tom);
  // Leaving through the admin area tells Tom's open tabs to load again; the bell listens to this signal.
  const leave = async (group: string) => {
    const arrived = signal();
    const response = await save(`/admin/api/groups/${group}`, cookies.admin, { intent: 'remove-member', accountId: tom });
    assert.equal(response.status, 200);
    await arrived;
  };
  assert.deepEqual(await bell(cookies.tom), ['Aufbauplan']);
  await leave(orga);
  assert.equal((await open(`/announcements/${id}`, cookies.tom)).status, 200);
  assert.deepEqual(await bell(cookies.tom), ['Aufbauplan']);
  await leave(technik);
  assert.equal((await open(`/announcements/${id}`, cookies.tom)).status, 404);
  assert.deepEqual(await bell(cookies.tom), []);
  assert.doesNotMatch(await html('/announcements', cookies.tom), /Aufbauplan/);
});

test('"Visible to" is checked and saved; without a value "All" applies, or the selection stays.', async (t) => {
  const { installation, cookies, groupId, open, html, save, publish, bell } = await setUp(t);
  const orga = await groupId('Orga');
  const id = await publish('Pizza', []);
  const audience = () => installation.sql(`SELECT string_agg(group_id::text, ',') FROM announcement_audience WHERE announcement_id = ${id}`);
  const update = async (fields: Record<string, string>, ids: string[] = []) => {
    const version = await installation.sql(`SELECT version FROM announcements WHERE id = ${id}`);
    return save(`/announcements/${id}/update`, cookies.kim, { version, title: 'Pizza', body: 'Text', ...fields }, ids);
  };
  assert.equal(await audience(), '');
  assert.deepEqual(await bell(cookies.paul), ['Pizza']);
  // Without a restriction there is no chip.
  assert.doesNotMatch(await html('/announcements', cookies.paul), /aria-label="Sichtbar für"/);

  assert.equal((await update({ readers: 'groups' })).status, 422);
  const malformed = await update({ readers: 'nobody' });
  assert.equal(malformed.status, 422);
  assert.deepEqual(await malformed.json(), { error: 'Ungültige Anfrage.' });
  // An unknown group stores nothing, not even the new title.
  assert.equal((await update({ title: 'Neu', readers: 'groups' }, [orga, '99999'])).status, 422);
  assert.equal(await installation.sql(`SELECT title FROM announcements WHERE id = ${id}`), 'Pizza');
  assert.equal((await save('/announcements/create', cookies.kim, { title: 'Zweite', body: 'Text', readers: 'groups' }, ['99999'])).status, 422);
  assert.equal(await installation.sql('SELECT count(*) FROM announcements'), '1');

  assert.equal((await update({ readers: 'groups' }, [orga, orga])).status, 200);
  assert.equal(await audience(), orga);
  assert.equal((await open(`/announcements/${id}`, cookies.paul)).status, 404);
  assert.deepEqual(await bell(cookies.paul), []);
  assert.equal((await update({})).status, 200);
  assert.equal(await audience(), orga);
  assert.equal((await update({ readers: 'all' })).status, 200);
  assert.equal(await audience(), '');
});

test('A deleted group does not open an announcement: without other recipients it is withdrawn.', async (t) => {
  const { installation, cookies, groupId, open, html, save, publish, bell } = await setUp(t);
  const [orga, technik] = [await groupId('Orga'), await groupId('Technik')];
  const only = await publish('Nur Orga', [orga]);
  const both = await publish('Orga und Technik', [orga, technik]);
  assert.match(await html('/admin/permissions/groups', cookies.admin), /Nur Orga/);

  assert.equal((await save(`/admin/api/groups/${orga}`, cookies.admin, { intent: 'delete' })).status, 200);
  assert.equal(await installation.sql(`SELECT withdrawn_at IS NOT NULL FROM announcements WHERE id = ${only}`), 't');
  assert.equal(await installation.sql(`SELECT withdrawn_at IS NULL FROM announcements WHERE id = ${both}`), 't');
  for (const cookie of [cookies.paul, cookies.mia]) {
    assert.equal((await open(`/announcements/${only}`, cookie)).status, 404);
    assert.deepEqual(await bell(cookie), []);
  }
  assert.equal((await open(`/announcements/${only}`, cookies.kim)).status, 200);
  assert.equal((await open(`/announcements/${only}`, cookies.admin)).status, 200);
  assert.deepEqual(await bell(cookies.tom), ['Orga und Technik']);
});

test('Saving while a chosen group is being deleted waits instead of deadlocking with the deletion.', async (t) => {
  const { installation, cookies, groupId, save, publish } = await setUp(t);
  const [orga, technik] = [await groupId('Orga'), await groupId('Technik')];
  const id = await publish('Aufbauplan', [orga, technik]);
  // Takes the locks of a group deletion in its order, with a pause in between for the save to arrive.
  const deletion = installation.sql(`
    BEGIN;
    SELECT 1 FROM groups WHERE id = ${technik} FOR UPDATE;
    SELECT pg_sleep(4);
    SELECT 1 FROM announcements WHERE id = ${id} FOR UPDATE;
    COMMIT;
  `);
  while (await installation.sql("SELECT count(*) FROM pg_stat_activity WHERE wait_event = 'PgSleep'") === '0') {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const saved = save(`/announcements/${id}/update`, cookies.kim, { version: '1', title: 'Neu', body: 'Text', readers: 'groups' }, [technik]);
  await deletion;
  assert.equal((await saved).status, 200);
});

test('On update, existing announcements keep applying to everyone.', async (t) => {
  const migrationsDirectory = await mkdtemp(`${root}.leetnet-upgrade-migrations.`);
  await chmod(migrationsDirectory, 0o755);
  const installation = isolatedInstallation(t, { migrationsDirectory });
  t.after(() => rm(migrationsDirectory, { recursive: true, force: true }));
  const added = 'V025__announcement_audience.sql';
  // The state before the update: without this migration and the later ones, which Flyway would apply ahead of it.
  const isEarlier = (source: string) => Number(/\/V(\d+)__[^/]*$/.exec(source)?.[1] ?? 0) < 25;
  await cp(`${root}db/migrations`, migrationsDirectory, { recursive: true, filter: isEarlier });
  await installation.migrate();
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Kim', 'Kim', 'Beispiel', 'x');
    INSERT INTO announcements (author_id, title, body) SELECT id, 'Pizza', 'Bis 19 Uhr' FROM accounts;
  `);

  await cp(`${root}db/migrations/${added}`, `${migrationsDirectory}/${added}`);
  await installation.compose(['run', '--rm', 'flyway']);

  assert.equal(await installation.sql('SELECT title FROM announcements'), 'Pizza');
  assert.equal(await installation.sql('SELECT count(*) FROM announcement_audience'), '0');
});
