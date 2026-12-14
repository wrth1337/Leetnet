import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Ohne NODE_ENV startet der Server im Produktionsmodus, nicht im Entwicklungsmodus.', async (t) => {
  // An undefined value removes the variable from the child process.
  const { request } = await startInstalledWebApp(t, 'Admin-Test-123', { env: { NODE_ENV: undefined } });
  // The development server serves hot reloading here; the production server has no such route.
  assert.equal((await request('/_next/webpack-hmr')).status, 404);
  // The login accepts only POST, so the app itself answers this GET.
  assert.equal((await request('/login')).status, 405);
});
