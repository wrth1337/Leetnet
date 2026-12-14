import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword, verifyPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Admins create participants with nickname, default password and group.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const guestHash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Gast', 'Gast', 'Beispiel', '${guestHash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'Gast' AND g.name = 'Teilnehmer'`);

  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const guest = await cookieFor('Gast', 'Teilnehmer-Test-123');
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const create = (cookie: string | null, firstName: string, lastName: string, requestOrigin = origin) =>
    request('/admin/api/participants', {
      method: 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: requestOrigin },
      body: new URLSearchParams({ firstName, lastName }),
    });
  const count = async () => installation.sql('SELECT count(*) FROM accounts');

  const before = await count();
  assert.equal((await create(null, 'Benjamin', 'Wirth')).status, 401);
  assert.equal((await create(guest, 'Benjamin', 'Wirth')).status, 403);
  assert.equal((await create(admin, 'Benjamin', 'Wirth', 'http://example.invalid')).status, 403);
  assert.equal((await create(admin, '  ', 'Wirth')).status, 422);
  assert.equal(await count(), before);

  // Two concurrent requests for the same name must end up with different nicknames.
  const responses = await Promise.all([create(admin, 'Benjamin', 'Wirth'), create(admin, 'Benjamin', 'Wirth')]);
  const created = await Promise.all(responses.map(async (response) => {
    assert.equal(response.status, 201);
    return await response.json() as { nickname: string; password: string };
  }));
  assert.deepEqual(created.map((c) => c.nickname).sort(), ['BWirth', 'BWirth2']);
  for (const { password } of created) assert.match(password, /^[A-ZÄÖÜ][a-zäöüß]+[A-ZÄÖÜ][a-zäöüß]+\d{4}$/);

  // Both accounts are in "Participants", the password is only stored as hash and works for login.
  for (const { nickname, password } of created) {
    const memberships = await installation.sql(`SELECT count(*) FROM group_memberships m
      JOIN accounts a ON a.id = m.account_id JOIN groups g ON g.id = m.group_id
      WHERE a.nickname = '${nickname}' AND g.name = 'Teilnehmer'`);
    assert.equal(memberships, '1');
    const hash = await installation.sql(`SELECT password_hash FROM accounts WHERE nickname = '${nickname}'`);
    assert.notEqual(hash, password);
    assert.ok(await verifyPassword(password, hash));
    assert.equal((await login(nickname, password)).status, 303);
  }
  assert.equal(await installation.sql("SELECT count(*) FROM group_memberships WHERE group_id = (SELECT id FROM groups WHERE name = 'Teilnehmer')"), '4');

  const page = await request('/admin/participants', { headers: { Cookie: admin } });
  assert.match(await page.text(), /Teilnehmer anlegen/);
});
