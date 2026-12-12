import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { hashPassword } from '../../src/server/accounts/password';
import { launchChromium } from '../fixtures/browser';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Password-Two-1';

async function signIn(page: Page, origin: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Zweiter');
  await page.getByLabel('Password').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Password').press('Enter')]);
}

test('Benutzermenü, Mein Konto, Statusseiten und Funktionsschalter erscheinen auf Englisch.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${await hashPassword(password)}')`);
  const browser = await launchChromium();
  t.after(() => browser.close());
  // The browser asks for English; the account has made no choice of its own.
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  await signIn(page, origin);
  await page.waitForFunction(() => document.title === 'My account – Leetnet');

  // "My account" through the user menu, by keyboard.
  await page.goto(`${origin}/`);
  await openSidebar(page);
  const menu = await interactive(page.getByRole('button', { name: /^User menu: Zweiter$/ }));
  await menu.press('Enter');
  assert.equal(await page.getByRole('button', { name: 'Sign out', exact: true }).and(page.locator('.user-menu *')).count(), 1);
  await Promise.all([
    page.waitForURL('**/account'),
    page.getByRole('link', { name: 'My account', exact: true }).and(page.locator('.user-menu *')).press('Enter'),
  ]);
  await page.getByRole('heading', { level: 1, name: 'My account' }).waitFor();
  for (const heading of ['Profile', 'Appearance', 'Notifications', 'Security', 'Session']) {
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
  }
  await page.getByLabel('Seat (optional)').waitFor();
  await page.getByRole('button', { name: 'Save nickname', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Change password', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Copy account ID', exact: true }).waitFor();
  await page.getByText('You do not belong to any group right now.').waitFor();

  // A server message comes in the language of the request, too.
  await page.getByLabel('Current password').fill('wrong');
  await page.getByLabel('New password').fill('Another-Password-2');
  await page.getByRole('button', { name: 'Change password', exact: true }).click();
  await page.getByText('The current password is wrong.').waitFor();

  // A status page: unknown address, with the way back and the title of the tab.
  const unknown = await page.goto(`${origin}/does-not-exist`);
  assert.equal(unknown?.status(), 404);
  await page.getByRole('heading', { level: 1, name: 'Page not found' }).waitFor();
  assert.match(await page.locator('main .notice').innerText(), /There is nothing at this address/);
  await page.waitForFunction(() => document.title === 'Not found – Leetnet');
  const back = page.getByRole('link', { name: 'Back to the home page', exact: true });
  await back.focus();
  await Promise.all([page.waitForURL(`${origin}/`), page.keyboard.press('Enter')]);

  // The status page of a switched-off area.
  await installation.sql("UPDATE installation SET disabled_features = ARRAY['chat'] WHERE singleton = true");
  await page.goto(`${origin}/chat`);
  await page.getByRole('heading', { level: 1, name: 'This feature is switched off' }).waitFor();
  assert.match(await page.locator('main .notice').innerText(), /The organizers have switched this area off/);
  await page.waitForFunction(() => document.title === 'This feature is switched off – Leetnet');
});

test('Die Funktionsschalter der Verwaltung zeigen Namen, Beschreibungen und den Dialog auf Englisch.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Password').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Password').press('Enter')]);

  await openSidebar(page);
  await Promise.all([
    page.waitForURL('**/admin/settings'),
    page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Settings', exact: true }).press('Enter'),
  ]);
  const features = page.locator('#feature-settings');
  await features.getByRole('heading', { name: 'Features', exact: true }).waitFor();
  await features.getByText('Chat rooms and direct messages.').waitFor();
  await features.getByText('News from the organizers with comments.').waitFor();

  const schedule = features.getByRole('switch', { name: 'Schedule', exact: true });
  await schedule.press('Space');
  const dialog = page.getByRole('dialog', { name: 'Switch off Schedule?' });
  await dialog.waitFor();
  await dialog.getByText('“Schedule” disappears for everyone right away.').waitFor();
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await installation.sql("SELECT coalesce(array_length(disabled_features, 1), 0) FROM installation WHERE singleton = true"), '0');
});
