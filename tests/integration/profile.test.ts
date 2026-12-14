import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Signed-in users see the profile of an account, deactivated ones without message, unknown ones as 404.', async (t) => {
  const { installation, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, status, seat)
    VALUES ('Anna', 'Anna', 'Arndt', '${hash}', 'active', NULL), ('Benni', 'Benjamin', 'Berg', '${hash}', 'active', 'B12'),
      ('Dora', 'Dora', 'Dorn', '${hash}', 'disabled', NULL)`);
  await installation.sql(`INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin'`);
  await installation.sql(`INSERT INTO groups (name) VALUES ('Turnierleitung')`);
  await installation.sql(`INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Benni' AND g.name = 'Turnierleitung'`);
  const participants = await installation.sql(`SELECT g.name FROM groups g JOIN installation i ON i.participant_group_id = g.id`);
  const idOf = (nickname: string) => installation.sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, benni, dora] = [await idOf('Anna'), await idOf('Benni'), await idOf('Dora')];
  const response = await login('Anna', 'Passwort-Test-1');
  const cookie = response.headers.get('set-cookie')!.split(';', 1)[0]!;
  // Only what the page shows: without the scripts that carry the data of the rendering.
  const profile = async (id: string) => {
    const page = await request(`/people/${id}`, { headers: { Cookie: cookie } });
    const html = await page.text();
    const main = /<main[\s\S]*?<\/main>/.exec(html)?.[0] ?? '';
    return { status: page.status, html, main };
  };

  const other = await profile(benni);
  assert.equal(other.status, 200);
  for (const shown of ['Benni', 'Benjamin Berg', 'B12', 'Turnierleitung', participants, 'Nachricht senden']) {
    assert.ok(other.main.includes(shown), `The profile does not mention "${shown}".`);
  }
  assert.ok(other.main.includes(`href="/chat/direct/${benni}"`));
  assert.ok(!other.main.includes('Deaktiviert'));
  assert.ok(!other.main.includes('href="/account"'));
  assert.ok(!other.html.includes('scrypt'), 'The password hash leaves the server.');

  const own = await profile(anna);
  assert.equal(own.status, 200);
  assert.ok(own.main.includes('href="/account"'));
  assert.ok(own.main.includes('Kein Platz eingetragen.'));
  assert.ok(!own.main.includes('Nachricht senden'));

  const disabled = await profile(dora);
  assert.equal(disabled.status, 200);
  assert.ok(disabled.main.includes('Deaktiviert'));
  assert.ok(!disabled.main.includes('Nachricht senden'));

  for (const unknown of ['999999', '0', 'abc', '99999999999999999999']) {
    assert.equal((await profile(unknown)).status, 404, unknown);
  }

  // Without a session there is no profile, only the way to the login.
  const anonymous = await request(`/people/${benni}`);
  assert.notEqual(anonymous.status, 200);
  assert.ok(!(await anonymous.text()).includes('Benjamin'));
});
