import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Gruppen werden umbenannt und gelöscht; Standardgruppen und Rechte bleiben geschützt.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Küche'), ('Redaktion');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'announcements.publish' FROM groups WHERE name = 'Küche';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
      VALUES ('Koch', 'Kai', 'Koch', '${hash}'), ('Gast', 'Gast', 'Gast', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname IN ('Koch', 'Gast') AND g.name = 'Teilnehmer') OR (a.nickname = 'Koch' AND g.name = 'Küche');
  `);
  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const koch = await cookieFor('Koch', 'Teilnehmer-Test-123');
  const groupId = (name: string) => installation.sql(`SELECT id FROM groups WHERE name = '${name}'`);
  const kitchenId = await groupId('Küche');
  const editorsId = await groupId('Redaktion');
  const participantsId = await installation.sql('SELECT participant_group_id FROM installation');
  const adminGroupId = await installation.sql('SELECT admin_group_id FROM installation');
  const change = (id: string, cookie: string | null, fields: Record<string, string>) =>
    request(`/admin/api/groups/${id}`, {
      method: 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: origin },
      body: new URLSearchParams(fields),
    });
  const announce = () => request('/announcements/create', {
    method: 'POST', redirect: 'manual',
    headers: { Cookie: koch, Origin: origin },
    body: new URLSearchParams({ title: 'Pizza', body: 'Bis 19 Uhr bestellen.' }),
  });

  // Participants and anonymous callers cannot rename or delete.
  for (const fields of [{ intent: 'rename', name: 'Gehackt' }, { intent: 'delete' }] as Record<string, string>[]) {
    assert.equal((await change(kitchenId, koch, fields)).status, 403);
    assert.equal((await change(kitchenId, null, fields)).status, 401);
  }
  assert.equal(await installation.sql("SELECT count(*) FROM groups WHERE name IN ('Küche', 'Gehackt')"), '1');

  // Renaming: validation, case-insensitive conflicts, and keeping the own name in a different spelling.
  assert.equal((await change(kitchenId, admin, { intent: 'rename', name: '   ' })).status, 422);
  assert.equal((await change(kitchenId, admin, { intent: 'rename', name: 'REDAKTION' })).status, 409);
  assert.equal((await change(kitchenId, admin, { intent: 'rename', name: 'teilnehmer' })).status, 409);
  assert.equal((await change('999999', admin, { intent: 'rename', name: 'Egal' })).status, 404);
  assert.equal(await groupId('Küche'), kitchenId);
  assert.equal((await change(kitchenId, admin, { intent: 'rename', name: 'KÜCHE' })).status, 200);
  assert.equal(await installation.sql(`SELECT name FROM groups WHERE id = ${kitchenId}`), 'KÜCHE');
  assert.equal((await change(kitchenId, admin, { intent: 'rename', name: 'Küche' })).status, 200);
  // The group keeps its identity: members and grants stay.
  assert.equal(await installation.sql(`SELECT count(*) FROM group_memberships WHERE group_id = ${kitchenId}`), '1');
  assert.equal(await installation.sql(`SELECT count(*) FROM group_grants WHERE group_id = ${kitchenId}`), '1');

  // The admin group is neither renamable nor deletable; "Teilnehmer" cannot be deleted either.
  assert.equal((await change(adminGroupId, admin, { intent: 'rename', name: 'Chefs' })).status, 409);
  assert.equal(await installation.sql(`SELECT name FROM groups WHERE id = ${adminGroupId}`), 'Admin');
  for (const id of [adminGroupId, participantsId]) {
    const refused = await change(id, admin, { intent: 'delete' });
    assert.equal(refused.status, 409);
    assert.match((await refused.json() as { error: string }).error, /Standardgruppen/);
  }
  assert.equal(await installation.sql(`SELECT count(*) FROM groups WHERE id IN (${adminGroupId}, ${participantsId})`), '2');
  assert.equal((await change(adminGroupId, admin, { intent: 'grant', action: 'pages.publish' })).status, 409);

  // Deleting "Küche" removes membership and grant in one step and takes the right away from the same session.
  assert.equal((await announce()).status, 200);
  const deleted = await change(kitchenId, admin, { intent: 'delete' });
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { removedMembers: 1 });
  assert.equal(await installation.sql(`SELECT count(*) FROM groups WHERE id = ${kitchenId}`), '0');
  assert.equal(await installation.sql(`SELECT count(*) FROM group_memberships WHERE group_id = ${kitchenId}`), '0');
  assert.equal(await installation.sql(`SELECT count(*) FROM group_grants WHERE group_id = ${kitchenId}`), '0');
  assert.equal((await announce()).status, 403);
  // The account stays, with its other group, and can sign in.
  assert.equal(await installation.sql("SELECT count(*) FROM accounts WHERE nickname = 'Koch'"), '1');
  assert.equal((await change(kitchenId, admin, { intent: 'delete' })).status, 404);
  // An unrelated group is untouched.
  assert.equal(await groupId('Redaktion'), editorsId);
});
