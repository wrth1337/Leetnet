import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive, openAdminArea } from '../fixtures/user-menu';

test('"/" focuses the search of the current view and Escape closes dialogs and detail panels.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const isFocused = (locator: Locator) => locator.evaluate((element) => element === document.activeElement);

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  const main = page.getByRole('navigation', { name: 'Hauptnavigation' });

  await main.getByRole('link', { name: 'Chat', exact: true }).click();
  await page.waitForURL('**/chat**');
  const chatSearch = await interactive(page.getByRole('searchbox', { name: 'Chats durchsuchen' }));
  await chatSearch.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('/');
  assert.equal(await isFocused(chatSearch), true);
  assert.equal(await chatSearch.inputValue(), '');
  // In a field the key is an ordinary character.
  await page.keyboard.press('/');
  assert.equal(await chatSearch.inputValue(), '/');

  await Promise.all([page.waitForURL(`${origin}/files`), main.getByRole('link', { name: 'Dateien', exact: true }).click()]);
  const fileSearch = await interactive(page.locator('#files-search'));
  await page.keyboard.press('/');
  assert.equal(await isFocused(fileSearch), true);
  assert.equal(await fileSearch.inputValue(), '');

  await openAdminArea(page);
  await page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).click();
  await page.waitForURL('**/admin/participants');
  const search = await interactive(page.locator('#participant-search'));
  await page.keyboard.press('/');
  assert.equal(await isFocused(search), true);
  await search.blur();

  // An open dialog keeps both keys to itself.
  await page.getByRole('button', { name: 'Teilnehmer anlegen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Teilnehmer anlegen' });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Abbrechen' }).focus();
  await page.keyboard.press('/');
  assert.equal(await isFocused(search), false);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });

  // Escape closes the detail panel and the focus returns to the row.
  const row = page.getByRole('list', { name: 'Teilnehmerkonten' }).getByRole('link', { name: /@Admin/ });
  await row.click();
  const details = page.getByRole('complementary', { name: /^Details:/ });
  await details.waitFor();
  await page.keyboard.press('Escape');
  await details.waitFor({ state: 'hidden' });
  assert.equal(await isFocused(row), true);
});
