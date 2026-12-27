import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Startpasswort-123';

test('The guide to the certificate is reached from the sign-in and from the user menu.', async (t) => {
  const { origin } = await startInstalledWebApp(t, password, { env: { LEETNET_HTTPS: 'on' } });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await (await browser.newContext({ locale: 'de-DE' })).newPage();
  await page.goto(origin);

  await page.getByRole('link', { name: 'Warnung des Browsers? Zertifikat einrichten' }).press('Enter');
  await page.getByRole('heading', { level: 1, name: 'HTTPS-Zertifikat' }).waitFor();
  const download = page.getByRole('link', { name: 'Stammzertifikat herunterladen' });
  assert.equal(await download.getAttribute('href'), '/leetnet-root.crt');
  await page.getByRole('heading', { level: 2, name: 'iPhone und iPad' }).waitFor();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await openSidebar(page);
  await (await interactive(page.getByRole('button', { name: /^Benutzermenü:/ }))).press('Enter');
  await page.getByRole('link', { name: 'HTTPS-Zertifikat' }).press('Enter');
  await page.waitForURL('**/https');
  await page.getByRole('heading', { level: 1, name: 'HTTPS-Zertifikat' }).waitFor();
});
