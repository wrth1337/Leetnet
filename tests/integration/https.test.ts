import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Startpasswort-123';

test('The help page on the certificate exists only with HTTPS and needs no account.', async (t) => {
  const on = await startInstalledWebApp(t, password, { env: { LEETNET_HTTPS: 'on' } });
  const off = await startInstalledWebApp(t, password);

  const help = await on.request('/https', { headers: { 'Accept-Language': 'de' } });
  assert.equal(help.status, 200);
  const html = await help.text();
  assert.match(html, /href="\/leetnet-root\.crt"/);
  assert.match(html, /Stammzertifikat herunterladen/);
  assert.match(await (await on.request('/', { headers: { 'Accept-Language': 'en' } })).text(), /href="\/https"/);

  assert.equal((await off.request('/https')).status, 404);
  assert.doesNotMatch(await (await off.request('/')).text(), /href="\/https"/);
});
