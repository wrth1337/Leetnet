import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Admins pflegen Namen, setzen Ersatzpasswörter und deaktivieren Konten; Teilnehmer dürfen das nicht.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Gast', 'Gast', 'Beispiel', '${hash}'), ('Opfer', 'Olga', 'Opfer', '${hash}')`);

  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const rejected = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.headers.get('location'), '/?login=invalid-credentials#login');
    assert.equal(response.headers.get('set-cookie')?.includes('leetnet_session=;') ?? true, true);
  };
  const guest = await cookieFor('Gast', 'Teilnehmer-Test-123');
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const victim = await cookieFor('Opfer', 'Teilnehmer-Test-123');
  const victimId = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Opfer'");
  const adminId = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Admin'");

  const act = (cookie: string | null, id: string, fields: Record<string, string>) =>
    request(`/admin/api/participants/${id}`, {
      method: 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: origin },
      body: new URLSearchParams(fields),
    });
  const names = { intent: 'names', firstName: 'Neu', lastName: 'Name' };

  // Participants and anonymous callers are rejected for every action and change nothing.
  for (const fields of [names, { intent: 'password' }, { intent: 'disable' }]) {
    assert.equal((await act(guest, victimId, fields)).status, 403);
    assert.equal((await act(null, victimId, fields)).status, 401);
  }
  assert.equal(await installation.sql("SELECT first_name || status FROM accounts WHERE nickname = 'Opfer'"), 'Olgaactive');
  assert.equal((await login('Opfer', 'Teilnehmer-Test-123')).status, 303);

  // Names: validation and success; admins appear in the list and keep editable names.
  assert.equal((await act(admin, victimId, { ...names, firstName: '  ' })).status, 422);
  assert.equal((await act(admin, victimId, { ...names, lastName: '\u202eemaN' })).status, 422);
  assert.equal((await act(admin, victimId, { ...names, firstName: '\u0410nna' })).status, 422);
  assert.equal((await act(admin, victimId, { ...names, firstName: 'Ａnna' })).status, 200);
  assert.equal(await installation.sql("SELECT first_name FROM accounts WHERE nickname = 'Opfer'"), 'Anna');
  const create = (firstName: string, lastName: string) => request('/admin/api/participants', {
    method: 'POST', headers: { Cookie: admin, Origin: origin }, body: new URLSearchParams({ firstName, lastName }),
  });
  assert.equal((await create('Eve', 'x\u200d')).status, 422);
  // The nickname made from the names would look like the admin's.
  const lookalike = await create('A', 'dmin');
  assert.equal(lookalike.status, 201);
  assert.equal(((await lookalike.json()) as { nickname: string }).nickname, 'Admin2');
  assert.equal((await act(admin, adminId, { intent: 'names', firstName: 'Leetnet', lastName: 'Orga' })).status, 200);
  // Neither the built-in admin nor the acting account can be disabled.
  assert.equal((await act(admin, adminId, { intent: 'disable' })).status, 409);
  assert.equal(await installation.sql("SELECT status || last_name FROM accounts WHERE nickname = 'Admin'"), 'activeOrga');
  assert.equal((await act(admin, victimId, names)).status, 200);
  assert.equal(await installation.sql("SELECT first_name || ' ' || last_name FROM accounts WHERE nickname = 'Opfer'"), 'Neu Name');

  // Password reset: the replacement works, the old password and the old session do not.
  assert.equal((await request('/account', { headers: { Cookie: victim } })).status, 200);
  const reset = await act(admin, victimId, { intent: 'password' });
  assert.equal(reset.status, 200);
  const { password } = await reset.json() as { password: string };
  await rejected('Opfer', 'Teilnehmer-Test-123');
  assert.equal((await login('Opfer', password)).status, 303);
  assert.equal((await request('/account', { headers: { Cookie: victim }, redirect: 'manual' })).status, 307);

  // Disabling: even a session created beforehand loses access.
  const session = await cookieFor('Opfer', password);
  assert.equal((await request('/account', { headers: { Cookie: session } })).status, 200);
  assert.equal((await act(admin, victimId, { intent: 'disable' })).status, 200);
  assert.equal((await request('/account', { headers: { Cookie: session }, redirect: 'manual' })).status, 307);
  await rejected('Opfer', password);
  assert.equal((await act(admin, victimId, { intent: 'password' })).status, 404);

  // Re-enabling restores the login; deleting needs the same admin rights as every other action.
  assert.equal((await act(guest, victimId, { intent: 'enable' })).status, 403);
  assert.equal((await act(null, victimId, { intent: 'delete' })).status, 401);
  assert.equal((await act(guest, victimId, { intent: 'delete' })).status, 403);
  assert.equal((await act(admin, victimId, { intent: 'enable' })).status, 200);
  assert.equal((await login('Opfer', password)).status, 303);
  assert.equal((await act(admin, victimId, { intent: 'enable' })).status, 404);
  assert.equal(await installation.sql("SELECT count(*) FROM accounts WHERE nickname = 'Opfer'"), '1');

  // Deleting: the built-in admin and the own account are protected.
  assert.equal((await act(admin, adminId, { intent: 'delete' })).status, 409);
  assert.equal(await installation.sql("SELECT count(*) FROM accounts WHERE nickname = 'Admin'"), '1');

  // A second admin cannot touch the built-in admin either, and none resets or removes the own account.
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Zweitadmin', 'Zora', 'Admin', '${hash}');
    INSERT INTO group_memberships (account_id, group_id) SELECT a.id, i.admin_group_id FROM accounts a, installation i WHERE a.nickname = 'Zweitadmin'`);
  const second = await cookieFor('Zweitadmin', 'Teilnehmer-Test-123');
  const secondId = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Zweitadmin'");
  for (const intent of ['delete', 'disable']) assert.equal((await act(second, adminId, { intent })).status, 409);
  for (const intent of ['delete', 'disable', 'password']) assert.equal((await act(second, secondId, { intent })).status, 409);
  assert.equal(await installation.sql("SELECT count(*) FROM accounts WHERE nickname IN ('Admin', 'Zweitadmin') AND status = 'active'"), '2');
  assert.equal((await request('/admin/participants', { headers: { Cookie: second } })).status, 200);

  // An account without content disappears with memberships and sessions; a second attempt finds nothing.
  await installation.sql(`INSERT INTO groups (name) VALUES ('Küche');
    INSERT INTO group_memberships (account_id, group_id) SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Opfer' AND g.name = 'Küche'`);
  const doomed = await cookieFor('Opfer', password);
  const deleted = await act(admin, victimId, { intent: 'delete' });
  assert.equal(deleted.status, 200);
  assert.equal(await installation.sql(`SELECT (SELECT count(*) FROM accounts WHERE id = ${victimId}) || '/' ||
    (SELECT count(*) FROM group_memberships WHERE account_id = ${victimId}) || '/' ||
    (SELECT count(*) FROM sessions WHERE account_id = ${victimId})`), '0/0/0');
  assert.equal((await request('/account', { headers: { Cookie: doomed }, redirect: 'manual' })).status, 307);
  await rejected('Opfer', password);
  assert.equal((await act(admin, victimId, { intent: 'delete' })).status, 404);

  // An account with a post is not deleted at all: it keeps account, memberships and post, and can be disabled instead.
  const authorId = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Gast'");
  await installation.sql(`INSERT INTO group_memberships (account_id, group_id) SELECT ${authorId}, participant_group_id FROM installation;
    INSERT INTO pages (author_id, title, body) VALUES (${authorId}, 'Hinweis', 'Text')`);
  const refused = await act(admin, authorId, { intent: 'delete' });
  assert.equal(refused.status, 409);
  assert.equal((await refused.json() as { reason?: string }).reason, 'has-content');
  assert.equal(await installation.sql(`SELECT (SELECT count(*) FROM accounts WHERE id = ${authorId}) || '/' ||
    (SELECT count(*) FROM group_memberships WHERE account_id = ${authorId}) || '/' ||
    (SELECT count(*) FROM pages WHERE author_id = ${authorId})`), '1/1/1');
  assert.equal((await request('/account', { headers: { Cookie: guest } })).status, 200);
  assert.equal((await act(admin, authorId, { intent: 'disable' })).status, 200);

  assert.match(await (await request('/admin/participants', { headers: { Cookie: admin } })).text(), /Teilnehmerkonten/);
});
