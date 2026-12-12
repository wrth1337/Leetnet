import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Login, account page and logout work over HTTP with PostgreSQL.', async (t) => {
  const initialPassword = 'Startpasswort-123';
  const { origin, installation, request, login } = await startInstalledWebApp(t, initialPassword);
  const requireLogin = async (cookie?: string) => {
    const response = await request('/account', cookie ? { headers: { Cookie: cookie } } : undefined);
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('location'), '/?login=required&next=%2Faccount#login');
  };
  const issueSession = async () => {
    const response = await login('organisator', initialPassword);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/account');
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie);
    assert.match(cookie, /^leetnet_session=[A-Za-z0-9_-]{43};/);
    assert.match(cookie, /;\s*HttpOnly/i);
    assert.match(cookie, /;\s*SameSite=lax/i);
    assert.match(cookie, /;\s*Max-Age=34560000/i);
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
  assert.match(accountHtml, /<h2 id="profile-card-title" class="profile-name">Organisator<\/h2>/);
  assert.match(accountHtml, /<p class="profile-fullname">Leetnet Admin<\/p>/);
  assert.match(accountHtml, /<li class="chip" data-color="neutral">Teilnehmer<\/li>/);
  assert.match(accountHtml, /<li class="chip" data-color="neutral">Redaktion<\/li>/);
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
  assert.match(logout.headers.get('set-cookie') ?? '', /^leetnet_session=;.*Max-Age=0/i);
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

test('Die Anmeldung führt an das ursprüngliche Ziel zurück, aber nie auf eine andere Seite.', async (t) => {
  const password = 'Startpasswort-123';
  const { origin, request } = await startInstalledWebApp(t, password);
  const signIn = (secret: string, next: string) => request('/login', {
    method: 'POST', headers: { Origin: origin }, body: new URLSearchParams({ nickname: 'Admin', password: secret, next }),
  });

  // A spoofed header of the client does not choose the target.
  const anonymous = await request('/chat?x=1', { headers: { 'x-leetnet-path': '/account' } });
  assert.equal(anonymous.headers.get('location'), '/?login=required&next=%2Fchat%3Fx%3D1#login');
  const loginPage = await (await request(anonymous.headers.get('location')!)).text();
  assert.match(loginPage, /Melde dich an, um fortzufahren\./);
  assert.match(loginPage, /<input type="hidden" name="next" value="\/chat\?x=1"\/>/);

  assert.equal((await signIn(password, '/chat')).headers.get('location'), '/chat');
  assert.equal((await signIn(password, '//evil.example')).headers.get('location'), '/account');
  assert.equal((await signIn(password, 'https://evil.example/')).headers.get('location'), '/account');
  assert.equal((await signIn('falsch', '/chat')).headers.get('location'), '/?login=invalid-credentials&next=%2Fchat#login');
});

test('Eine Sitzung verlängert sich durch Nutzung, höchstens einmal pro Stunde.', async (t) => {
  const password = 'Startpasswort-123';
  const { installation: { sql }, request, login } = await startInstalledWebApp(t, password);
  const cookie = (await login('Admin', password)).headers.getSetCookie()[0]!.split(';')[0]!;
  const remainingHours = async () => Number(await sql('SELECT EXTRACT(EPOCH FROM expires_at - CURRENT_TIMESTAMP) / 3600 FROM sessions'));
  const loadAfterSetting = async (remaining: string) => {
    await sql(`UPDATE sessions SET expires_at = CURRENT_TIMESTAMP + INTERVAL '${remaining}'`);
    assert.equal((await request('/account', { headers: { Cookie: cookie } })).status, 200);
    return remainingHours();
  };

  // Renewed less than an hour ago: nothing is written.
  const recent = await loadAfterSetting('23 hours 30 minutes');
  assert.ok(recent > 23.4 && recent <= 23.5, `${recent}`);
  for (const remaining of ['22 hours', '5 minutes']) {
    const renewed = await loadAfterSetting(remaining);
    assert.ok(renewed > 23.9 && renewed <= 24, `${remaining} → ${renewed}`);
  }
});
