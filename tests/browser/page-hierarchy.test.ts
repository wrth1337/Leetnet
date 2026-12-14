import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive, openAdminArea } from '../fixtures/user-menu';
import { openRowMenu } from '../fixtures/row-menu';

test('An admin creates "Netzwerk" with two subpages, sorts them and follows the breadcrumb trail back from the menu.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await Promise.all([
    page.waitForURL('**/admin/pages'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Seiten' }).press('Enter'),
  ]);

  const createPage = async (title: string, parent?: string) => {
    await Promise.all([page.waitForURL('**/admin/pages/new'), page.getByRole('link', { name: 'Seite verfassen' }).press('Enter')]);
    await page.getByLabel('Titel').fill(title);
    if (parent) {
      await page.getByRole('combobox', { name: 'Übergeordnete Seite' }).click();
      await page.getByRole('option', { name: parent, exact: true }).click();
    }
    await page.getByLabel('Text', { exact: true }).fill(`Alles zu ${title}.`);
    await page.getByRole('button', { name: 'Speichern' }).press('Enter');
    await page.getByText('Die Seite ist gespeichert.').waitFor();
    await Promise.all([page.waitForURL('**/admin/pages'), page.getByRole('button', { name: 'Abbrechen' }).press('Enter')]);
  };
  await createPage('Netzwerk');
  await createPage('LAN', 'Netzwerk');
  await createPage('WLAN', 'Netzwerk');

  // The list shows the hierarchy: the parent first, its subpages indented below.
  const titles = page.getByRole('table', { name: 'Seiten' }).getByRole('rowheader').getByRole('link');
  assert.deepEqual(await titles.allInnerTexts(), ['Netzwerk', 'LAN', 'WLAN']);
  assert.equal(await page.locator('th.subpage-title').count(), 2);
  await openRowMenu(page, 'Netzwerk');
  await Promise.all([
    page.waitForURL('**/admin/pages?navigation=saved*'),
    page.getByRole('button', { name: /In Navigation aufnehmen\s*: Netzwerk/ }).press('Enter'),
  ]);

  // Reordering with the keyboard.
  await openRowMenu(page, 'WLAN');
  await Promise.all([
    page.waitForURL('**/admin/pages?order=saved*'),
    page.getByRole('button', { name: 'Nach oben: WLAN' }).press('Enter'),
  ]);
  assert.deepEqual(await titles.allInnerTexts(), ['Netzwerk', 'WLAN', 'LAN']);
  await openRowMenu(page, 'WLAN');
  assert.equal(await page.getByRole('button', { name: 'Nach oben: WLAN' }).isDisabled(), true);
  await page.keyboard.press('Escape');

  // A parent with subpages offers no parent of its own.
  await openRowMenu(page, 'Netzwerk');
  await Promise.all([page.waitForURL('**/admin/pages/*/edit'), page.getByRole('link', { name: 'Bearbeiten: Netzwerk' }).press('Enter')]);
  await page.getByText('Diese Seite hat Unterseiten').waitFor();
  assert.equal(await page.getByLabel('Übergeordnete Seite').count(), 0);

  // Open a subpage through the sidebar: the parent stays a link, its button shows the subpages below it.
  const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await page.goto(origin);
  const expand = await interactive(navigation.getByRole('button', { name: 'Unterseiten von „Netzwerk“' }));
  assert.equal(await navigation.getByRole('link', { name: 'LAN', exact: true }).count(), 0);
  await expand.press('Enter');
  assert.deepEqual(await navigation.getByRole('list', { name: 'Seiten' }).getByRole('link').allInnerTexts(), ['Netzwerk', 'WLAN', 'LAN']);
  await Promise.all([page.waitForURL('**/pages/*'), navigation.getByRole('link', { name: 'LAN', exact: true }).press('Enter')]);
  await page.getByRole('heading', { level: 1, name: 'LAN' }).waitFor();
  const breadcrumb = page.getByRole('navigation', { name: 'Brotkrumenpfad' });
  await Promise.all([
    page.waitForURL((url) => /\/pages\/\d+$/.test(url.pathname)),
    breadcrumb.getByRole('link', { name: 'Netzwerk' }).press('Enter'),
  ]);
  await page.getByRole('heading', { level: 1, name: 'Netzwerk' }).waitFor();
  assert.equal(await breadcrumb.count(), 0);

  // The delete confirmation names the subpages, which stay as pages of their own.
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await Promise.all([
    page.waitForURL('**/admin/pages'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Seiten' }).press('Enter'),
  ]);
  await openRowMenu(page, 'Netzwerk');
  await page.getByRole('button', { name: 'Löschen: Netzwerk' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Seite löschen' });
  await dialog.waitFor();
  assert.deepEqual(await dialog.getByRole('listitem').allInnerTexts(), ['WLAN', 'LAN']);
  await dialog.getByRole('button', { name: 'Endgültig löschen' }).press('Enter');
  await dialog.getByRole('status').waitFor();
  await dialog.getByRole('button', { name: 'Schließen' }).press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  await page.locator('th.subpage-title').first().waitFor({ state: 'detached' });
  assert.deepEqual((await titles.allInnerTexts()).sort(), ['LAN', 'WLAN']);
});
