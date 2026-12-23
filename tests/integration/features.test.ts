import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Only admins switch features off and on, and nothing but known features.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const participantHash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Gast', 'Gast', 'Beispiel', '${participantHash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE a.nickname = 'Gast' AND g.name = 'Teilnehmer'`);

  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const participant = await cookieFor('Gast', 'Teilnehmer-Test-123');
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const save = (cookie: string, fields: Record<string, string>, requestOrigin = origin) => request('/admin/api/features', {
    method: 'POST',
    headers: { Cookie: cookie, Origin: requestOrigin },
    body: new URLSearchParams(fields),
  });
  const stored = () => installation.sql('SELECT disabled_features FROM installation');
  const switches = async () => {
    const response = await request('/admin/settings', { headers: { Cookie: admin } });
    assert.equal(response.status, 200);
    const html = await response.text();
    return [...html.matchAll(/role="switch"[^>]*aria-checked="(true|false)"/g)].map(([, checked]) => checked === 'true');
  };

  // A new installation has everything switched on.
  assert.equal(await stored(), '{}');
  assert.deepEqual(await switches(), Array(11).fill(true));

  const off = { feature: 'schedule', enabled: 'off' };
  assert.equal((await save(participant, off)).status, 403);
  assert.equal((await save(admin, off, 'http://example.invalid')).status, 403);
  assert.equal((await save('', off)).status, 401);
  for (const fields of [{ feature: 'profiles', enabled: 'off' }, { enabled: 'off' }, { feature: 'schedule', enabled: 'false' }, { feature: 'schedule' }]) {
    assert.equal((await save(admin, fields as Record<string, string>)).status, 400, JSON.stringify(fields));
  }
  assert.equal(await stored(), '{}');

  const saved = await save(admin, off);
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { enabled: false });
  // Repeating it changes nothing.
  assert.equal((await save(admin, off)).status, 200);
  assert.equal(await stored(), '{schedule}');
  assert.deepEqual(await switches(), [true, true, true, false, true, true, true, true, true, true, true]);

  // Two switches at once do not undo each other.
  const both = await Promise.all(['chat', 'pages'].map((feature) => save(admin, { feature, enabled: 'off' })));
  assert.deepEqual(both.map(({ status }) => status), [200, 200]);
  assert.deepEqual(await switches(), [false, true, true, false, true, false, true, true, true, true, true]);

  for (const feature of ['schedule', 'chat', 'pages']) {
    assert.equal((await save(admin, { feature, enabled: 'on' })).status, 200);
  }
  assert.equal(await stored(), '{}');
});
