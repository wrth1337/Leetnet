import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { grantableActions } from '../../src/domain/group-actions';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Die Gruppe „Admin“ ist die einzige Quelle für Admin-Status; der eingebaute Admin bleibt Mitglied.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Orga', 'Olaf', 'Orga', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, i.participant_group_id FROM accounts a CROSS JOIN installation i WHERE a.nickname = 'Orga'`);

  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const orga = await cookieFor('Orga', 'Teilnehmer-Test-123');
  const orgaId = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Orga'");
  const adminId = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Admin'");
  const adminGroupId = await installation.sql('SELECT admin_group_id FROM installation');
  const post = (path: string, cookie: string, fields: Record<string, string>) => request(path, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: origin },
    body: new URLSearchParams(fields),
  });
  const changeAdminGroup = (cookie: string, fields: Record<string, string>) => post(`/admin/api/groups/${adminGroupId}`, cookie, fields);
  const dashboard = (cookie: string) => request('/admin/permissions', { headers: { Cookie: cookie } });
  const participantsPage = (cookie: string) => request('/admin/participants', { headers: { Cookie: cookie } });
  const isMember = (accountId: string) => installation.sql(
    `SELECT count(*) FROM group_memberships WHERE account_id = ${accountId} AND group_id = ${adminGroupId}`,
  );

  // The participant list shows admins, and the admin group shows all rights instead of switches.
  const participantsHtml = await (await participantsPage(admin)).text();
  // Its row carries the admin group as a red chip; the default group is left out of the rows.
  assert.ok(/>@(<!-- -->)?<bdi>Admin<\/bdi>(<!-- -->)?<\/span><\/span><span class="list-row-trailing"><span class="chips"><span class="chip" data-color="red">Admin<\/span><\/span><\/span><\/a>/.test(participantsHtml), 'The built-in admin is missing from the participant list.');
  const html = await (await dashboard(admin)).text();
  const allRights = new RegExp(`<th scope="row"><span class="chip" data-color="red">Admin</span></th><td colspan="${grantableActions.length}">Alle Rechte</td>`, 'i');
  assert.ok(allRights.test(html), 'The admin group does not show all rights.');
  assert.ok(!html.includes('aria-label="Admin: '), 'The admin group offers single grant switches.');
  assert.ok(html.includes('aria-label="Teilnehmer: Seiten veröffentlichen"'), 'Other groups lost their switches.');

  // A participant cannot make themselves an admin.
  assert.equal((await changeAdminGroup(orga, { intent: 'add-member', accountId: orgaId })).status, 403);
  assert.equal((await dashboard(orga)).status, 403);

  // Joining the admin group grants the dashboard to the existing session.
  assert.equal((await changeAdminGroup(admin, { intent: 'add-member', accountId: orgaId })).status, 200);
  assert.equal((await dashboard(orga)).status, 200);
  // Admins hold every global right without any grant to their groups.
  assert.equal(await installation.sql("SELECT count(*) FROM group_grants gg JOIN group_memberships m USING (group_id) JOIN accounts a ON a.id = m.account_id WHERE a.nickname = 'Orga'"), '0');
  assert.equal((await post('/admin/api/party-name', orga, { partyName: 'ColdOak LAN' })).status, 303);

  // Leaving the admin group takes effect for the same session.
  assert.equal((await changeAdminGroup(admin, { intent: 'remove-member', accountId: orgaId })).status, 200);
  const revoked = await dashboard(orga);
  assert.equal(revoked.status, 403);
  assert.equal((await post('/admin/api/party-name', orga, { partyName: 'Nach Entzug' })).status, 403);

  // The built-in admin can neither leave the admin group nor be disabled.
  const removal = await changeAdminGroup(admin, { intent: 'remove-member', accountId: adminId });
  assert.equal(removal.status, 409);
  assert.match((await removal.json() as { error: string }).error, /eingebaute Admin-Konto/);
  assert.equal(await isMember(adminId), '1');
  assert.equal((await post(`/admin/api/participants/${adminId}`, admin, { intent: 'disable' })).status, 409);
  assert.equal(await installation.sql("SELECT status FROM accounts WHERE nickname = 'Admin'"), 'active');
  assert.equal((await dashboard(admin)).status, 200);

  // The grants of the admin group are not changeable one by one.
  assert.equal((await changeAdminGroup(admin, { intent: 'grant', action: 'pages.publish' })).status, 409);
  assert.equal(await installation.sql(`SELECT count(*) FROM group_grants WHERE group_id = ${adminGroupId}`), '0');
});
