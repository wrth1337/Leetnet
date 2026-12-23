import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { solidPng } from '../fixtures/images';

test('Only admins change the logo, and the server serves what the bytes are.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123', { ownDatabase: true });
  const participantHash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Gast', 'Gast', 'Beispiel', '${participantHash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'Gast' AND g.name = 'Teilnehmer'`);
  const cookieFor = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const participant = await cookieFor('Gast', 'Teilnehmer-Test-123');
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const upload = (cookie: string, bytes: Uint8Array, requestOrigin = origin) => {
    const body = new FormData();
    body.set('logo', new Blob([Buffer.from(bytes)], { type: 'image/png' }), 'logo.png');
    return request('/admin/api/party-logo', { method: 'POST', headers: { Cookie: cookie, Origin: requestOrigin }, body });
  };
  const remove = (cookie: string) => request('/admin/api/party-logo/remove', { method: 'POST', headers: { Cookie: cookie, Origin: origin } });
  const state = () => installation.sql('SELECT coalesce(logo_type, \'none\') || \':\' || logo_version FROM installation');

  // Without a logo, the address answers with the default mark, even signed out.
  const fallback = await request('/logo?v=0');
  assert.equal(fallback.status, 200);
  assert.equal(fallback.headers.get('content-type'), 'image/svg+xml');
  assert.match(fallback.headers.get('cache-control') ?? '', /immutable/);
  assert.equal(await state(), 'none:0');

  const png = solidPng(200, 30, 30);
  assert.equal((await upload(participant, png)).status, 403);
  assert.equal((await upload(admin, png, 'http://example.invalid')).status, 403);
  assert.equal((await remove(participant)).status, 403);
  assert.equal(await state(), 'none:0');

  const svg = await upload(admin, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
  assert.equal(svg.headers.get('location'), '/admin/settings?logo=invalid#party-logo');
  const tooLarge = await upload(admin, Buffer.concat([png, Buffer.alloc(1024 * 1024)]));
  assert.equal(tooLarge.headers.get('location'), '/admin/settings?logo=too-large#party-logo');
  const noFile = await request('/admin/api/party-logo', { method: 'POST', headers: { Cookie: admin, Origin: origin }, body: new FormData() });
  assert.equal(noFile.headers.get('location'), '/admin/settings?logo=invalid#party-logo');
  assert.equal(await state(), 'none:0');

  const saved = await upload(admin, png);
  assert.equal(saved.headers.get('location'), '/admin/settings?logo=saved#party-logo');
  assert.equal(await state(), 'image/png:1');
  const served = await request('/logo?v=1');
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), png);

  // The sidebar and the tab carry the version in the address.
  const page = await (await request('/', { headers: { Cookie: admin } })).text();
  assert.match(page, /\/logo\?v=1/);

  assert.equal((await upload(admin, solidPng(0, 0, 200))).status, 303);
  assert.equal(await state(), 'image/png:2');

  const removed = await remove(admin);
  assert.equal(removed.headers.get('location'), '/admin/settings?logo=removed#party-logo');
  assert.equal(await state(), 'none:3');
  // A second removal changes nothing.
  assert.equal((await remove(admin)).status, 303);
  assert.equal(await state(), 'none:3');
  assert.equal((await request('/logo?v=3')).headers.get('content-type'), 'image/svg+xml');
});
