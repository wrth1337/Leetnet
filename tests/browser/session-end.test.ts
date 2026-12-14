import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';

test('If the session ends while a page is open, a persistent message leads to the sign-in and back.', async (t) => {
  const { origin, request } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Startseite' }).click();
  await page.waitForURL(`${origin}/`);
  // The bell has loaded, so the live connection stands.
  await page.getByRole('button', { name: /^Benachrichtigungen/ }).waitFor();
  const notice = page.getByRole('region', { name: 'Hinweise' }).getByRole('alert');
  assert.equal(await notice.count(), 0);

  // The session is ended elsewhere.
  const session = (await page.context().cookies()).map(({ name, value }) => `${name}=${value}`).join('; ');
  await request('/logout', { method: 'POST', redirect: 'manual', headers: { Cookie: session, Origin: origin } });

  await notice.filter({ hasText: 'Du bist abgemeldet.' }).waitFor();
  assert.equal(await notice.getByRole('button').count(), 0);
  await notice.getByRole('link', { name: 'Anmelden' }).press('Enter');
  await page.waitForURL('**/?login=required*');
  await page.getByRole('button', { name: 'Anmelden' }).waitFor();
});
