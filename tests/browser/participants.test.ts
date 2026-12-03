import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openUserMenuEntry } from '../fixtures/user-menu';

test('Ein Admin legt über den Dialog per Tastatur ein Konto an und findet es in der Tabelle.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openUserMenuEntry(page, 'Verwaltung')]);
  const navigation = page.getByRole('navigation', { name: 'Verwaltung' });
  await Promise.all([page.waitForURL('**/admin/participants'), navigation.getByRole('link', { name: 'Teilnehmer' }).press('Enter')]);

  // Open the dialog with the keyboard only.
  const open = page.getByRole('button', { name: 'Teilnehmer anlegen' });
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Teilnehmer anlegen' });
  await dialog.waitFor();
  await dialog.getByLabel('Vorname').fill('Benjamin');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Wirth');
  await page.keyboard.press('Enter');

  // The result stays in the dialog: nickname and the one-time password.
  await dialog.getByText('Standardpasswort').waitFor();
  assert.equal(await dialog.locator('code').first().innerText(), 'BWirth');
  assert.match(await dialog.locator('code').nth(1).innerText(), /^[A-ZÄÖÜ][a-zäöüß]+[A-ZÄÖÜ][a-zäöüß]+\d{4}$/);

  // Escape closes the dialog and the focus returns to the button that opened it.
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await open.evaluate((element) => element === document.activeElement), true);

  // The new row appears and survives a search for the last name; the password is gone.
  const row = page.getByRole('row').filter({ hasText: 'BWirth' });
  await row.waitFor();
  assert.match(await row.innerText(), /Teilnehmer/);
  await page.getByLabel('Suche nach Name oder Nickname').fill('wirth');
  assert.equal(await row.count(), 1);
  await page.getByLabel('Suche nach Name oder Nickname').fill('nichtvorhanden');
  await page.getByText('Keine Konten gefunden').waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal((await page.content()).includes('Standardpasswort'), false);
});
