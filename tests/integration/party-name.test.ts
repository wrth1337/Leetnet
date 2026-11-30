import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Nur Admins können den LAN-Party-Namen über HTTP ändern.', async (t) => {
  const { installation, request, login, origin, output } = await startInstalledWebApp(t, 'Admin-Test-123');
  const participantHash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Gast', 'Gast', 'Beispiel', '${participantHash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE a.nickname = 'Gast' AND g.name = 'Teilnehmer'`);

  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/account');
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie);
    return cookie.split(';', 1)[0]!;
  };
  const participant = await cookieFor('Gast', 'Teilnehmer-Test-123');
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const save = (cookie: string, partyName: string, requestOrigin = origin) => request('/admin/party-name', {
    method: 'POST',
    headers: { Cookie: cookie, Origin: requestOrigin },
    body: new URLSearchParams({ partyName }),
  });

  assert.equal(await installation.sql('SELECT party_name FROM installation'), 'LANtern');
  assert.equal((await save(participant, 'Unerlaubt')).status, 403);
  assert.equal((await save(admin, 'Unerlaubt', 'http://example.invalid')).status, 403);
  assert.equal(await installation.sql('SELECT party_name FROM installation'), 'LANtern');

  const invalid = await save(admin, '  \t  ');
  assert.equal(invalid.status, 303);
  assert.equal(invalid.headers.get('location'), '/admin?party=invalid#party-settings');
  assert.equal(await installation.sql('SELECT party_name FROM installation'), 'LANtern');

  const updated = await save(admin, '  Northcon  ');
  assert.equal(updated.status, 303);
  assert.equal(updated.headers.get('location'), '/admin?party=saved#party-settings');
  assert.equal(await installation.sql('SELECT party_name FROM installation'), 'Northcon');

  await installation.sql("UPDATE accounts SET is_admin = false WHERE nickname = 'Admin'");
  assert.equal((await save(admin, 'Nach Entzug')).status, 403);
  assert.equal(await installation.sql('SELECT party_name FROM installation'), 'Northcon');

  const beforeRestart = (await installation.compose(['port', 'db', '5432'])).stdout.trim();
  const stablePort = new URL(`http://${beforeRestart}`).port;
  assert.ok(stablePort);
  await installation.compose(['up', '-d', '--wait', '--force-recreate', 'db'], { LANTERN_DB_PORT: stablePort });
  const afterRestart = (await installation.compose(['port', 'db', '5432'])).stdout.trim();
  assert.equal(afterRestart, beforeRestart, 'The test database port changed during the restart.');
  assert.equal(await installation.sql('SELECT party_name FROM installation'), 'Northcon');
  const reopened = await request('/');
  assert.equal(reopened.status, 200);
  const reopenedHtml = await reopened.text();
  assert.match(reopenedHtml, /<title>Northcon<\/title>/, `The saved name was not displayed after restarting PostgreSQL.\n${output()}`);

  await installation.sql("UPDATE accounts SET is_admin = true WHERE nickname = 'Admin'; DELETE FROM installation");
  const failed = await save(admin, 'Neuer Name');
  assert.equal(failed.status, 303);
  assert.equal(failed.headers.get('location'), '/admin?party=failed#party-settings');
  const errorPage = await request('/admin?party=failed', { headers: { Cookie: admin } });
  const errorHtml = await errorPage.text();
  assert.match(errorHtml, /Der LAN-Name konnte nicht gespeichert werden/);
  assert.match(errorHtml, /Der LAN-Name konnte nicht geladen werden/);
  assert.doesNotMatch(errorHtml, /name="partyName"/);
});
