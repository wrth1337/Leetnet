import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AdminLog } from '../../src/server/admin-log';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Log-1';

async function setUp(t: Parameters<typeof startInstalledWebApp>[0]) {
  const app = await startInstalledWebApp(t, 'Admin-Test-123');
  const { installation: { sql }, request, login } = app;
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teil', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id) SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Tina' AND g.name = 'Orga';
  `);
  const cookieOf = async (nickname: string, secret: string) =>
    (await login(nickname, secret)).headers.getSetCookie()[0]!.split(';')[0]!;
  const get = (path: string, Cookie?: string) => request(path, { headers: Cookie ? { Cookie } : {} });
  return { ...app, sql, get, cookieOf };
}

test('Only admins see the log: everybody else gets 404, also with every right that can be granted.', async (t) => {
  const { sql, get, cookieOf } = await setUp(t);
  const tina = await cookieOf('Tina', password);
  await sql(`INSERT INTO group_grants (group_id, action_key) SELECT g.id, a.key FROM groups g, actions a WHERE g.name = 'Orga'`);
  assert.equal((await get('/admin/log', tina)).status, 404);
  assert.equal((await get('/admin/log/entries', tina)).status, 404);
  assert.equal((await get('/admin/log')).status, 307);
  assert.equal((await get('/admin/log/entries')).status, 401);

  const admin = await cookieOf('Admin', 'Admin-Test-123');
  const page = await get('/admin/log', admin);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<h1>Protokoll<\/h1>/);
  assert.equal((await get('/admin/log/entries', admin)).status, 200);
});

test('Entries come newest first in parts, filtered by person, kind, time and text, with links to what still exists.', async (t) => {
  const { sql, get, cookieOf } = await setUp(t);
  const admin = await cookieOf('Admin', 'Admin-Test-123');
  const read = async (query = '') => {
    const response = await get(`/admin/log/entries?${query}`, admin);
    assert.equal(response.status, 200, query);
    return await response.json() as AdminLog;
  };
  const idOf = (table: string, column: string, value: string) => sql(`SELECT id FROM ${table} WHERE ${column} = '${value}'`);
  const tinaId = await idOf('accounts', 'nickname', 'Tina');
  const adminId = await idOf('accounts', 'nickname', 'Admin');
  const groupId = await idOf('groups', 'name', 'Orga');

  // 60 older entries of a deleted account and an automatic backup, then one each about a group and a deleted room.
  await sql(`
    INSERT INTO admin_events (created_at, actor_name, action, target_kind, summary)
      SELECT '2026-12-11 10:00:00+01', 'Weg', 'setting.logo-removed', 'setting', 'Removed the party logo' FROM generate_series(1, 60);
    INSERT INTO admin_events (created_at, action, target_kind, target_name, summary)
      VALUES ('2026-12-11 12:00:00+01', 'backup.created', 'backup', 'a.tar', 'Created the backup "a.tar" 100%');
    INSERT INTO admin_events (created_at, actor_id, actor_name, action, target_kind, target_id, target_name, summary) VALUES
      ('2026-12-12 09:00:00+01', ${adminId}, 'Admin', 'group.created', 'group', ${groupId}, 'Orga', 'Created group "Orga" (#${groupId})'),
      ('2026-12-12 09:30:00+01', ${adminId}, 'Admin', 'room.deleted', 'room', 999, 'Weg', 'Deleted room "Weg" (#999) with 0 messages');
  `);

  const first = await read();
  assert.equal(first.entries.length, 50);
  assert.deepEqual(first.entries.slice(0, 3).map(({ action }) => action), ['room.deleted', 'group.created', 'backup.created']);
  assert.equal(first.entries[0]!.link, null);
  assert.deepEqual(first.entries[1]!.link, { label: `"Orga" (#${groupId})`, href: `/admin/permissions/groups?group=${groupId}` });
  assert.equal(first.entries[2]!.actor, null);
  const second = await read(`before=${first.next}`);
  assert.equal(second.entries.length, 13);
  assert.equal(second.next, null);
  assert.equal(new Set([...first.entries, ...second.entries].map(({ id }) => id)).size, 63);

  assert.deepEqual(first.persons.map(({ kind, label }) => [kind, label]),
    [['account', 'Admin'], ['deleted', 'Weg'], ['none', null]]);
  const actions = async (query: string) => (await read(query)).entries.map(({ action }) => action);
  assert.deepEqual(await actions(`person=id:${adminId}`), ['room.deleted', 'group.created']);
  assert.deepEqual(await actions(`person=id:${tinaId}`), []);
  assert.deepEqual(await actions('person=none'), ['backup.created']);
  assert.equal((await actions('person=name:Weg')).length, 50);
  assert.deepEqual(await actions('kind=group'), ['group.created']);
  assert.deepEqual(await actions('from=2026-12-11T12:00&to=2026-12-12T09:00'), ['group.created', 'backup.created']);
  assert.deepEqual(await actions('search=ORGA'), ['group.created']);
  assert.deepEqual(await actions('search=room.del'), ['room.deleted']);
  // The signs of the pattern language are searched for as they are.
  assert.deepEqual(await actions('search=100%25'), ['backup.created']);
  assert.deepEqual(await actions('search=_'), []);
});
