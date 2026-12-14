import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Altes-Passwort-1';

test('The language is saved on the account; signed out, cookie and browser language decide.', async (t) => {
  const { installation, request, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('BWirth', 'Benjamin', 'Wirth', '${hash}'), ('BWirth2', 'Bernd', 'Wirth', '${hash}')`);
  const languageOf = (nickname: string) =>
    installation.sql(`SELECT coalesce(language, 'none') FROM accounts WHERE nickname = '${nickname}'`);
  const post = (language: string, cookie = '', withOrigin = true) => request('/language', {
    method: 'POST',
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(withOrigin ? { Origin: origin } : {}) },
    body: new URLSearchParams({ language }),
  });
  const html = async (headers: Record<string, string> = {}, path = '/') => (await request(path, { headers })).text();
  const langOf = async (headers: Record<string, string> = {}) => (await html(headers)).match(/<html[^>]*lang="([^"]+)"/)?.[1];
  const cookiesOf = (response: Response) => response.headers.getSetCookie().map((cookie) => cookie.split(';', 1)[0]!);
  const signIn = async (nickname: string, cookie = '') => {
    const response = await request('/login', {
      method: 'POST', headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
      body: new URLSearchParams({ nickname, password }),
    });
    assert.equal(response.status, 303);
    const cookies = cookiesOf(response);
    return {
      session: cookies.find((entry) => entry.startsWith('leetnet_session='))!,
      language: cookies.find((entry) => entry.startsWith('leetnet-language=')),
    };
  };

  // Signed out: the browser decides, German without a language the app speaks, the cookie before the browser.
  assert.equal(await langOf(), 'de');
  assert.equal(await langOf({ 'Accept-Language': 'en-US,en;q=0.9' }), 'en');
  assert.equal(await langOf({ 'Accept-Language': 'fr-FR' }), 'de');
  assert.equal(await langOf({ 'Accept-Language': 'en-US', Cookie: 'leetnet-language=de' }), 'de');
  assert.match(await html({ 'Accept-Language': 'en-US' }), />Sign in</);
  assert.match(await html({ 'Accept-Language': 'en-US' }, '/?login=invalid-credentials'), /Wrong nickname or password\./);

  // The switch of the sign-in page sets the cookie for a year.
  const chosen = await post('en');
  assert.equal(chosen.status, 200);
  assert.match(chosen.headers.get('set-cookie')!, /leetnet-language=en;.*Max-Age=31536000.*SameSite=lax/i);

  // A choice made before the rename still counts until a new one replaces it, which removes the old cookie.
  assert.equal(await langOf({ 'Accept-Language': 'de-DE', Cookie: 'lantern-language=en' }), 'en');
  assert.equal(await langOf({ Cookie: 'lantern-language=en; leetnet-language=de' }), 'de');
  const replaced = cookiesOf(await post('de', 'lantern-language=en'));
  assert.deepEqual(replaced.sort(), ['lantern-language=', 'leetnet-language=de']);
  assert.ok(!cookiesOf(await post('en')).some((cookie) => cookie.startsWith('lantern-language')));

  // Foreign origins and unknown languages change nothing; the message comes in the language of the request.
  assert.equal((await post('en', '', false)).status, 403);
  const { session } = await signIn('BWirth');
  const unknown = await post('fr', `${session}; leetnet-language=en`);
  assert.equal(unknown.status, 422);
  assert.deepEqual(await unknown.json(), { error: 'That language is not available.' });
  assert.equal(unknown.headers.get('set-cookie'), null);
  assert.equal((await post('', session)).status, 422);
  // Signing in without a choice leaves the account without one.
  assert.equal(await languageOf('BWirth'), 'none');

  // Signed in the choice is stored on the account and beats the cookie and the browser.
  assert.equal((await post('en', session)).status, 200);
  assert.equal(await languageOf('BWirth'), 'en');
  assert.equal(await langOf({ Cookie: `${session}; leetnet-language=de`, 'Accept-Language': 'de-DE' }), 'en');
  assert.match(await html({ Cookie: session }, '/account'), /<span class="select-value">English<\/span>/);

  // Signing in on another device sets the cookie to the choice of the account, whatever it held before.
  const otherDevice = await signIn('BWirth', 'leetnet-language=de');
  assert.equal(otherDevice.language, 'leetnet-language=en');
  assert.equal(await languageOf('BWirth'), 'en');

  // An account without a choice takes over the one made on the sign-in page.
  const second = await signIn('BWirth2', 'leetnet-language=en');
  assert.equal(second.language, 'leetnet-language=en');
  assert.equal(await languageOf('BWirth2'), 'en');
  // The old cookie of the sign-in page is taken over the same way.
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('BWirth3', 'Berta', 'Wirth', '${hash}')`);
  const fromOldCookie = await signIn('BWirth3', 'lantern-language=en');
  assert.equal(fromOldCookie.language, 'leetnet-language=en');
  assert.equal(await languageOf('BWirth3'), 'en');
  // The other account is untouched, and the database refuses anything else.
  assert.equal(await languageOf('BWirth'), 'en');
  await assert.rejects(installation.sql("UPDATE accounts SET language = 'fr' WHERE nickname = 'BWirth2'"));
});
