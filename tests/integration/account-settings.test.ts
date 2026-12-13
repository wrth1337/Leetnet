import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NotificationFeed } from '../../src/domain/notifications';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Teilnehmer ändern Nickname und Passwort und behalten Konto-ID und Gruppen.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Altes-Passwort-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('BWirth', 'Benjamin', 'Wirth', '${hash}'), ('BWirth2', 'Bernd', 'Wirth', '${hash}')`);
  await installation.sql("INSERT INTO groups (name) VALUES ('Küche')");
  await installation.sql(`INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'BWirth' AND g.name IN ('Küche', 'Teilnehmer')`);
  const accountId = () => installation.sql("SELECT string_agg(id::text, ',') FROM accounts WHERE first_name = 'Benjamin'");
  const groupNames = () => installation.sql(
    `SELECT string_agg(g.name, ',' ORDER BY g.name) FROM group_memberships m JOIN groups g ON g.id = m.group_id
     JOIN accounts a ON a.id = m.account_id WHERE a.first_name = 'Benjamin'`);
  const idBefore = await accountId();
  const groupsBefore = await groupNames();
  assert.equal(groupsBefore, 'Küche,Teilnehmer');

  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const post = (path: string, cookie: string | null, fields: Record<string, string>, withOrigin = true) =>
    request(path, {
      method: 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(withOrigin ? { Origin: origin } : {}) },
      body: new URLSearchParams(fields),
    });
  const cookie = await cookieFor('BWirth', 'Altes-Passwort-1');
  const other = await cookieFor('BWirth', 'Altes-Passwort-1');

  // The page shows names and groups.
  const page = await (await request('/account', { headers: { Cookie: cookie } })).text();
  assert.match(page, /Benjamin Wirth/);
  assert.match(page, /Küche/);
  assert.match(page, /Teilnehmer/);

  // Anonymous callers and foreign origins are rejected.
  assert.equal((await post('/account/nickname', null, { nickname: 'Neu' })).status, 401);
  assert.equal((await post('/account/nickname', cookie, { nickname: 'Neu' }, false)).status, 403);
  assert.equal((await post('/account/password', null, { currentPassword: 'x', newPassword: 'Neues-Passwort-1' })).status, 401);

  // A taken nickname (even in another letter case) is refused and the old login keeps working.
  assert.equal((await post('/account/nickname', cookie, { nickname: 'bwirth2' })).status, 409);
  assert.equal((await post('/account/nickname', cookie, { nickname: '   ' })).status, 422);

  // Nobody passes for another account: no reordering characters, no mixed alphabets, no lookalikes of names in
  // use or of protected ones.
  await post('/account/nickname', cookie, { nickname: 'Coca' });
  const holder = await cookieFor('Coca', 'Altes-Passwort-1');
  assert.equal((await post('/account/nickname', holder, { nickname: '\u202enimdA' })).status, 422);
  assert.equal((await post('/account/nickname', holder, { nickname: '\u0410dmin' })).status, 422);
  for (const nickname of ['Adm1n', 'ADMINISTRATOR']) {
    const refused = await post('/account/nickname', holder, { nickname });
    assert.equal(refused.status, 409);
    assert.match(((await refused.json()) as { error: string }).error, /zu ähnlich/);
  }
  const otherCookie = await cookieFor('BWirth2', 'Altes-Passwort-1');
  // Cyrillic letters only, but it looks exactly like "Coca".
  assert.equal((await post('/account/nickname', otherCookie, { nickname: '\u0421\u043e\u0441\u0430' })).status, 409);
  assert.equal((await post('/account/nickname', holder, { nickname: 'Jürgen' })).status, 200);
  assert.equal((await post('/account/nickname', holder, { nickname: 'BWirth' })).status, 200);
  assert.equal((await login('BWirth', 'Altes-Passwort-1')).status, 303);

  // A free nickname applies to the next sign-in; the old one no longer opens the account.
  assert.equal((await post('/account/nickname', cookie, { nickname: 'Benni' })).status, 200);
  assert.equal((await request('/account', { headers: { Cookie: cookie } })).status, 200);
  assert.equal((await login('BWirth', 'Altes-Passwort-1')).headers.get('location'), '/?login=invalid-credentials#login');
  const renewed = await cookieFor('Benni', 'Altes-Passwort-1');
  assert.equal(await accountId(), idBefore);
  assert.equal(await groupNames(), groupsBefore);
  assert.match(await (await request('/account', { headers: { Cookie: renewed } })).text(), /Küche/);

  // Password: wrong current password and weak new password change nothing.
  assert.equal((await post('/account/password', cookie, { currentPassword: 'falsch', newPassword: 'Neues-Passwort-1' })).status, 403);
  assert.equal((await post('/account/password', cookie, { currentPassword: 'Altes-Passwort-1', newPassword: 'kurz' })).status, 422);
  assert.equal((await login('Benni', 'Altes-Passwort-1')).status, 303);

  // A correct change keeps this session, ends the others and replaces the password.
  assert.equal((await post('/account/password', cookie, { currentPassword: 'Altes-Passwort-1', newPassword: 'Neues-Passwort-1' })).status, 200);
  assert.equal((await request('/account', { headers: { Cookie: cookie } })).status, 200);
  assert.equal((await request('/account', { headers: { Cookie: other }, redirect: 'manual' })).status, 307);
  assert.equal((await login('Benni', 'Altes-Passwort-1')).headers.get('location'), '/?login=invalid-credentials#login');
  assert.equal((await login('Benni', 'Neues-Passwort-1')).status, 303);
  assert.equal(await accountId(), idBefore);
  assert.equal(await groupNames(), groupsBefore);
});

test('Der eingebaute Admin behält den Nickname Admin, kann aber sein Passwort ändern.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Altes-Passwort-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('BWirth', 'Benjamin', 'Wirth', '${hash}')`);
  const post = (path: string, cookie: string, fields: Record<string, string>) =>
    request(path, { method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams(fields) });
  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };

  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const page = await (await request('/account', { headers: { Cookie: admin } })).text();
  assert.match(page, /eingebauten Admin-Kontos ist fest/);
  const refused = await post('/account/nickname', admin, { nickname: 'Chef' });
  assert.equal(refused.status, 403);
  assert.match((await refused.json() as { error: string }).error, /eingebauten Admin-Kontos/);
  assert.equal((await login('Admin', 'Admin-Test-123')).status, 303);
  assert.equal((await login('Chef', 'Admin-Test-123')).headers.get('location'), '/?login=invalid-credentials#login');

  assert.equal((await post('/account/password', admin, { currentPassword: 'Admin-Test-123', newPassword: 'Neues-Passwort-1' })).status, 200);
  assert.equal((await login('Admin', 'Neues-Passwort-1')).status, 303);

  // Other accounts can still rename themselves and see an editable field.
  const user = await cookieFor('BWirth', 'Altes-Passwort-1');
  assert.doesNotMatch(await (await request('/account', { headers: { Cookie: user } })).text(), /eingebauten Admin-Kontos ist fest/);
  assert.equal((await post('/account/nickname', user, { nickname: 'Benni' })).status, 200);
});

test('Jedes Konto speichert seinen eigenen Skin; der Server rendert ihn direkt.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Altes-Passwort-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('BWirth', 'Benjamin', 'Wirth', '${hash}'), ('BWirth2', 'Bernd', 'Wirth', '${hash}')`);
  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const post = (cookie: string | null, skin: string, withOrigin = true) =>
    request('/account/skin', {
      method: 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(withOrigin ? { Origin: origin } : {}) },
      body: new URLSearchParams({ skin }),
    });
  const skinOf = async (nickname: string) =>
    installation.sql(`SELECT coalesce(skin, 'none') FROM accounts WHERE nickname = '${nickname}'`);
  const rendered = async (cookie: string | null) =>
    (await (await request('/', { headers: cookie ? { Cookie: cookie } : {} })).text()).match(/<html[^>]*data-skin="([^"]+)"/)?.[1];

  const cookie = await cookieFor('BWirth', 'Altes-Passwort-1');
  assert.equal(await rendered(null), 'catppuccin-mocha');
  assert.equal(await rendered(cookie), 'catppuccin-mocha');

  // Anonymous callers, foreign origins and unknown skins change nothing.
  assert.equal((await post(null, 'cs16')).status, 401);
  assert.equal((await post(cookie, 'cs16', false)).status, 403);
  assert.equal((await post(cookie, 'neon')).status, 422);
  assert.equal(await skinOf('BWirth'), 'none');

  // The choice is stored on the account, so a new sign-in on another device sees it.
  assert.equal((await post(cookie, 'cs16')).status, 200);
  assert.equal(await skinOf('BWirth'), 'cs16');
  const otherDevice = await cookieFor('BWirth', 'Altes-Passwort-1');
  assert.equal(await rendered(otherDevice), 'cs16');
  assert.match(await (await request('/account', { headers: { Cookie: otherDevice } })).text(), /checked="" value="cs16"/);

  // Other accounts and signed-out visitors keep the default.
  assert.equal(await rendered(await cookieFor('BWirth2', 'Altes-Passwort-1')), 'catppuccin-mocha');
  assert.equal(await rendered(null), 'catppuccin-mocha');

  // A stored skin that no longer exists falls back to the default.
  await installation.sql("UPDATE accounts SET skin = 'removed-skin' WHERE nickname = 'BWirth'");
  assert.equal(await rendered(cookie), 'catppuccin-mocha');
});

test('Die Ton-Einstellung gilt am Konto: gespeichert für jede Anmeldung und mit den Benachrichtigungen geliefert.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Altes-Passwort-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('BWirth', 'Benjamin', 'Wirth', '${hash}'), ('BWirth2', 'Bernd', 'Wirth', '${hash}')`);
  const cookieFor = async (nickname: string) => {
    const response = await login(nickname, 'Altes-Passwort-1');
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const post = (cookie: string | null, sound: string, withOrigin = true) =>
    request('/account/sound', {
      method: 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(withOrigin ? { Origin: origin } : {}) },
      body: new URLSearchParams({ sound }),
    });
  const soundOf = async (cookie: string) =>
    (await (await request('/notifications', { headers: { Cookie: cookie } })).json() as NotificationFeed).sound;

  const cookie = await cookieFor('BWirth');
  const device = await cookieFor('BWirth');
  assert.equal(await soundOf(cookie), true);

  // Anonymous callers, foreign origins and other values change nothing.
  assert.equal((await post(null, 'off')).status, 401);
  assert.equal((await post(cookie, 'off', false)).status, 403);
  assert.equal((await post(cookie, 'false')).status, 422);
  assert.equal(await soundOf(cookie), true);

  // A session that was already open elsewhere learns it with its next load, and so does a new sign-in.
  assert.equal((await post(cookie, 'off')).status, 200);
  assert.equal(await soundOf(device), false);
  assert.equal(await soundOf(await cookieFor('BWirth')), false);
  assert.equal(await soundOf(await cookieFor('BWirth2')), true);

  assert.equal((await post(device, 'on')).status, 200);
  assert.equal(await soundOf(cookie), true);
});
