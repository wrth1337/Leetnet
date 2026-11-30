import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Login, account page and logout work over HTTP with PostgreSQL.', async (t) => {
  const initialPassword = 'Startpasswort-123';
  const { origin, installation, request, login } = await startInstalledWebApp(t, initialPassword);
  const requireLogin = async (cookie?: string) => {
    const response = await request('/account', cookie ? { headers: { Cookie: cookie } } : undefined);
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('location'), '/?login=required#login');
  };
  const issueSession = async () => {
    const response = await login('organisator', initialPassword);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/account');
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie);
    assert.match(cookie, /^lantern_session=[A-Za-z0-9_-]{43};/);
    assert.match(cookie, /;\s*HttpOnly/i);
    assert.match(cookie, /;\s*SameSite=lax/i);
    assert.match(cookie, /;\s*Max-Age=86400/i);
    return cookie.split(';', 1)[0]!;
  };

  await requireLogin();

  const wrongPassword = await login('Admin', 'Falsches-Passwort');
  assert.equal(wrongPassword.status, 303);
  assert.equal(wrongPassword.headers.get('location'), '/?login=invalid-credentials#login');
  assert.equal(wrongPassword.headers.get('set-cookie'), null);
  const failurePage = await request(wrongPassword.headers.get('location')!);
  assert.match(await failurePage.text(), /Nickname oder Passwort ist ungültig\./);

  await installation.sql("UPDATE accounts SET nickname = 'Organisator' WHERE nickname = 'Admin'");
  const oldNickname = await login('Admin', initialPassword);
  assert.equal(oldNickname.headers.get('location'), wrongPassword.headers.get('location'));
  assert.equal(oldNickname.headers.get('set-cookie'), null);
  assert.equal(await installation.sql('SELECT count(*) FROM sessions'), '0');

  const cookie = await issueSession();
  await installation.sql(`WITH added_group AS (INSERT INTO groups (name) VALUES ('Redaktion') RETURNING id)
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN added_group g WHERE a.nickname = 'Organisator'`);
  const account = await request('/account', { headers: { Cookie: cookie } });
  assert.equal(account.status, 200);
  assert.match(account.headers.get('cache-control') ?? '', /no-store/);
  const accountHtml = await account.text();
  assert.match(accountHtml, /<dd>Organisator<\/dd>/);
  assert.match(accountHtml, /<dd>LANtern Admin<\/dd>/);
  assert.match(accountHtml, /<li>Teilnehmer<\/li>/);
  assert.match(accountHtml, /<li>Redaktion<\/li>/);
  assert.doesNotMatch(accountHtml, /scrypt-v1|Startpasswort-123/);

  const foreignLogout = await request('/logout', {
    method: 'POST',
    headers: { Origin: 'https://example.test', Cookie: cookie },
  });
  assert.equal(foreignLogout.status, 403);
  assert.equal(await installation.sql('SELECT count(*) FROM sessions'), '1');

  const logout = await request('/logout', { method: 'POST', headers: { Origin: origin, Cookie: cookie } });
  assert.equal(logout.status, 303);
  assert.equal(logout.headers.get('location'), '/#login');
  assert.match(logout.headers.get('set-cookie') ?? '', /^lantern_session=;.*Max-Age=0/i);
  await requireLogin(cookie);
  assert.equal(await installation.sql('SELECT count(*) FROM sessions'), '0');

  const expiredCookie = await issueSession();
  await installation.sql("UPDATE sessions SET expires_at = CURRENT_TIMESTAMP - INTERVAL '1 second'");
  await requireLogin(expiredCookie);

  const disabledCookie = await issueSession();
  await installation.sql("UPDATE accounts SET status = 'disabled' WHERE nickname = 'Organisator'");
  await requireLogin(disabledCookie);
  const disabledLogin = await login('organisator', initialPassword);
  assert.equal(disabledLogin.status, 303);
  assert.equal(disabledLogin.headers.get('location'), wrongPassword.headers.get('location'));
  assert.equal(disabledLogin.headers.get('set-cookie'), null);
});
