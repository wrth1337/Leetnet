import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Admins verwalten Gruppen, Mitglieder und Freigaben; Teilnehmer dürfen nur lesen.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Koch', 'Karla', 'Koch', '${hash}'), ('Gast', 'Gustav', 'Gast', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, i.participant_group_id FROM accounts a CROSS JOIN installation i WHERE a.nickname IN ('Koch', 'Gast')`);

  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const koch = await cookieFor('Koch', 'Teilnehmer-Test-123');
  const accountId = (nickname: string) => installation.sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const kochId = await accountId('Koch');
  const adminId = await accountId('Admin');
  const groupsOf = (nickname: string) => installation.sql(`SELECT string_agg(g.name, ',' ORDER BY g.name)
    FROM group_memberships m JOIN groups g ON g.id = m.group_id JOIN accounts a ON a.id = m.account_id
    WHERE a.nickname = '${nickname}'`);
  // Effective actions as readSession() derives them: the union over all groups of the account.
  const actionsOf = async (nickname: string) => (await installation.sql(`SELECT COALESCE(string_agg(DISTINCT gg.action_key, ','), '')
    FROM accounts a JOIN group_memberships m ON m.account_id = a.id JOIN group_grants gg ON gg.group_id = m.group_id
    WHERE a.nickname = '${nickname}'`));

  const post = (path: string, cookie: string | null, fields: Record<string, string>) =>
    request(path, {
      method: 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: origin },
      body: new URLSearchParams(fields),
    });

  // Anonymous callers and participants are rejected and change nothing.
  assert.equal((await post('/admin/api/groups', koch, { name: 'Schlupfloch' })).status, 403);
  assert.equal((await post('/admin/api/groups', null, { name: 'Schlupfloch' })).status, 401);
  assert.equal(await installation.sql("SELECT count(*) FROM groups WHERE name = 'Schlupfloch'"), '0');

  // Admin: create the group, with validation and case-insensitive duplicate detection.
  assert.equal((await post('/admin/api/groups', admin, { name: '   ' })).status, 422);
  const created = await post('/admin/api/groups', admin, { name: 'Küche' });
  assert.equal(created.status, 201);
  const { id: kitchenId } = await created.json() as { id: string };
  assert.equal((await post('/admin/api/groups', admin, { name: 'KÜCHE' })).status, 409);

  const change = (cookie: string | null, fields: Record<string, string>, id = kitchenId) =>
    post(`/admin/api/groups/${id}`, cookie, fields);
  const defaultId = await installation.sql('SELECT participant_group_id FROM installation');

  // A participant cannot assign themselves or change grants.
  const attempts: Record<string, string>[] = [
    { intent: 'add-member', accountId: kochId },
    { intent: 'grant', action: 'pages.publish' },
  ];
  for (const fields of attempts) {
    assert.equal((await change(koch, fields)).status, 403);
    assert.equal((await change(null, fields)).status, 401);
  }
  assert.equal(await groupsOf('Koch'), 'Teilnehmer');

  // The participant reads their own groups.
  assert.match(await (await request('/account', { headers: { Cookie: koch } })).text(), /Teilnehmer/);

  // Admin: add Koch in addition to Teilnehmer, grant, and the right becomes effective; repeating is harmless.
  assert.equal(await actionsOf('Koch'), '');
  assert.equal((await change(admin, { intent: 'add-member', accountId: kochId })).status, 200);
  assert.equal((await change(admin, { intent: 'add-member', accountId: kochId })).status, 200);
  assert.equal(await groupsOf('Koch'), 'Küche,Teilnehmer');
  assert.equal((await change(admin, { intent: 'grant', action: 'announcements.publish' })).status, 200);
  assert.equal(await actionsOf('Koch'), 'announcements.publish');
  assert.equal(await actionsOf('Gast'), '');
  assert.match(await (await request('/account', { headers: { Cookie: koch } })).text(), /Küche/);
  assert.match(await (await request('/admin/permissions', { headers: { Cookie: admin } })).text(), /Küche/);

  // Colours: the default groups start with their own, a new group neutral or with the chosen one.
  const colorOf = (id: string) => installation.sql(`SELECT color FROM groups WHERE id = ${id}`);
  const adminGroupId = await installation.sql('SELECT admin_group_id FROM installation');
  assert.equal(await colorOf(adminGroupId), 'red');
  assert.equal(await colorOf(defaultId), 'neutral');
  assert.equal(await colorOf(kitchenId), 'neutral');
  const orga = await post('/admin/api/groups', admin, { name: 'Orga', color: 'green' });
  assert.equal(orga.status, 201);
  assert.equal(await colorOf((await orga.json() as { id: string }).id), 'green');
  assert.equal((await post('/admin/api/groups', admin, { name: 'Bunt', color: '#ff0000' })).status, 422);
  assert.equal(await installation.sql("SELECT count(*) FROM groups WHERE name = 'Bunt'"), '0');

  assert.equal((await change(admin, { intent: 'color', color: 'teal' })).status, 200);
  assert.equal(await colorOf(kitchenId), 'teal');
  for (const fields of [{ intent: 'color', color: 'black' }, { intent: 'color' }] as Record<string, string>[]) {
    assert.equal((await change(admin, fields)).status, 422);
  }
  assert.equal((await change(koch, { intent: 'color', color: 'pink' })).status, 403);
  assert.equal((await change(null, { intent: 'color', color: 'pink' })).status, 401);
  assert.equal(await colorOf(kitchenId), 'teal');
  assert.equal((await change(admin, { intent: 'color', color: 'pink' }, '999999')).status, 404);
  // The default groups may be recoloured too.
  assert.equal((await change(admin, { intent: 'color', color: 'blue' }, defaultId)).status, 200);
  assert.equal(await colorOf(defaultId), 'blue');
  // The database refuses what the application would never write.
  await assert.rejects(installation.sql(`UPDATE groups SET color = 'black' WHERE id = ${kitchenId}`));
  // The profile shows each group in its colour.
  assert.match(await (await request(`/people/${kochId}`, { headers: { Cookie: koch } })).text(), /data-color="teal"[^>]*>Küche</);

  // Validation and protected targets.
  assert.equal((await change(admin, { intent: 'grant', action: 'unknown.action' })).status, 422);
  assert.equal((await change(admin, { intent: 'add-member', accountId: adminId })).status, 200);
  assert.equal((await change(admin, { intent: 'add-member', accountId: '999999' })).status, 404);
  assert.equal((await change(admin, { intent: 'grant', action: 'pages.publish' }, '999999')).status, 404);
  assert.equal((await change(admin, { intent: 'remove-member', accountId: kochId }, defaultId)).status, 409);
  assert.equal((await change(admin, { intent: 'bogus' })).status, 400);

  // A second group granting the same action keeps the right when the first one loses it.
  const second = await post('/admin/api/groups', admin, { name: 'Redaktion' });
  const { id: editorsId } = await second.json() as { id: string };
  assert.equal((await change(admin, { intent: 'add-member', accountId: kochId }, editorsId)).status, 200);
  assert.equal((await change(admin, { intent: 'grant', action: 'announcements.publish' }, editorsId)).status, 200);
  assert.equal((await change(admin, { intent: 'revoke', action: 'announcements.publish' })).status, 200);
  assert.equal(await actionsOf('Koch'), 'announcements.publish');

  // Removing the last source of the right revokes it; the other memberships stay.
  assert.equal((await change(admin, { intent: 'remove-member', accountId: kochId }, editorsId)).status, 200);
  assert.equal(await actionsOf('Koch'), '');
  assert.equal((await change(admin, { intent: 'remove-member', accountId: kochId })).status, 200);
  assert.equal(await groupsOf('Koch'), 'Teilnehmer');
});
