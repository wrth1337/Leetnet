import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';

test('A form entry answers requests of the UI with JSON and plain forms with a page and a message.', async (t) => {
  const { request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const admin = (await login('Admin', 'Admin-Test-123')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const send = (path: string, fields: Record<string, string>, headers: Record<string, string> = {}) =>
    request(path, { method: 'POST', headers: { Cookie: admin, Origin: origin, ...headers }, body: new URLSearchParams(fields) });
  const html = { Accept: 'text/html,application/xhtml+xml' };
  const expectJson = async (response: Response, status: number, error: string) => {
    assert.equal(response.status, status);
    assert.match(response.headers.get('content-type') ?? '', /^application\/json/);
    assert.deepEqual(await response.json(), { error });
  };
  const missing = '/admin/api/pages/99999';

  const foreign = { Origin: 'http://example.invalid' };
  await expectJson(await send(missing, { move: 'up' }, foreign), 403, 'Ungültige Anfrage.');
  // A foreign page is never led into the app, even if it posts a form.
  await expectJson(await send(missing, { move: 'up' }, { ...foreign, ...html }), 403, 'Ungültige Anfrage.');
  await expectJson(await send(missing, { move: 'up' }, { Cookie: '' }), 401, 'Bitte melde dich an.');
  await expectJson(await send(missing, { move: 'up' }), 404, 'Die Seite existiert nicht.');
  await expectJson(await send(missing, { move: 'sideways' }), 422, 'Ungültige Anfrage.');

  const redirected = async (response: Response, location: string) => {
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), location);
  };
  await redirected(await send(missing, { move: 'up' }, html), '/admin/pages?error=not-found#admin-pages');
  await redirected(await send(missing, { move: 'sideways' }, html), '/admin/pages?error=invalid#admin-pages');
  await redirected(await send(missing, { move: 'up' }, { ...html, Cookie: '' }),
    `/?login=required&next=${encodeURIComponent('/admin/pages#admin-pages')}#login`);

  const page = await request('/admin/pages?error=not-found', { headers: { Cookie: admin } });
  assert.match(await page.text(), /Der Eintrag existiert nicht mehr\./);
});
