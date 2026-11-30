import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('The admin dashboard checks the signed-in account on direct HTTP requests', async (t) => {
  const adminPassword = 'Admin-Test-123';
  const participantPassword = 'Participant-Test-123';
  const { installation, request, login } = await startInstalledWebApp(t, adminPassword);
  const participantHash = await hashPassword(participantPassword);
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion');
    INSERT INTO actions (key) VALUES ('posts.publish');
    INSERT INTO group_grants (group_id, action_key)
    SELECT id, 'posts.publish' FROM groups WHERE name = 'Redaktion';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Martina', 'Martina', 'Beispiel', '${participantHash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE a.nickname = 'Martina' AND g.name IN ('Teilnehmer', 'Redaktion');
  `);

  const sessionHeaders = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/account');
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie);
    return { Cookie: cookie.split(';', 1)[0]! };
  };

  const anonymous = await request('/admin');
  assert.equal(anonymous.status, 307);
  assert.equal(anonymous.headers.get('location'), '/?login=required#login');

  const participantHeaders = await sessionHeaders('Martina', participantPassword);
  const forbidden = await request('/admin', { headers: participantHeaders });
  assert.equal(forbidden.status, 307);
  assert.equal(forbidden.headers.get('location'), '/account?admin=forbidden');
  const participantAccount = await request('/account?admin=forbidden', { headers: participantHeaders });
  assert.equal(participantAccount.status, 200);
  const participantHtml = await participantAccount.text();
  assert.match(participantHtml, /Du hast keinen Zugriff auf die Verwaltung\./);
  assert.doesNotMatch(participantHtml, /href="\/admin"|Beiträge veröffentlichen/);

  const adminHeaders = await sessionHeaders('Admin', adminPassword);
  const adminAccount = await request('/account', { headers: adminHeaders });
  assert.match(await adminAccount.text(), /href="\/admin"/);
  const dashboard = await request('/admin', { headers: adminHeaders });
  assert.equal(dashboard.status, 200);
  const dashboardHtml = await dashboard.text();
  assert.match(dashboardHtml, /<h1>Verwaltung<\/h1>/);
  assert.match(dashboardHtml, /<h3>Teilnehmer<\/h3>/);
  assert.match(dashboardHtml, /<h3>Redaktion<\/h3>/);
  assert.match(dashboardHtml, /<li>Beiträge veröffentlichen<\/li>/);

  await installation.sql("UPDATE accounts SET is_admin = false WHERE nickname = 'Admin'");
  const revoked = await request('/admin', { headers: adminHeaders });
  assert.equal(revoked.status, 307);
  assert.equal(revoked.headers.get('location'), '/account?admin=forbidden');
});
