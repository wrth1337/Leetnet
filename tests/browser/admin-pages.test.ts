import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openAdminArea } from '../fixtures/user-menu';
import { openRowMenu } from '../fixtures/row-menu';

test('Ein Admin legt eine Seite mit Liste an, prüft die Vorschau, nimmt sie in die Navigation auf und löscht sie wieder.', async (t) => {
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
  await page.getByText('Es gibt noch keine Seiten.').waitFor();

  // The editor opens inside the admin area from the visible button.
  await Promise.all([page.waitForURL('**/admin/pages/new'), page.getByRole('link', { name: 'Neue Seite' }).press('Enter')]);
  assert.equal(await page.getByRole('navigation', { name: 'Verwaltung' }).count(), 1);
  await page.getByLabel('Titel').fill('Netzwerk und Strom');
  await page.getByLabel('Text', { exact: true }).fill('## Anschluss\n\n- Kabel\n- Steckdose\n\nMit **Vorsicht** und <b>ohne HTML</b>.');

  // The preview shows the rendered list and keeps injected markup as text.
  await page.getByRole('button', { name: 'Vorschau' }).press('Enter');
  const preview = page.getByRole('region', { name: 'Vorschau' });
  assert.equal(await preview.locator('ul > li').count(), 2);
  assert.equal(await preview.getByRole('heading', { name: 'Anschluss' }).count(), 1);
  assert.equal(await preview.locator('strong').innerText(), 'Vorsicht');
  assert.equal(await preview.locator('b').count(), 0);
  assert.match(await preview.innerText(), /<b>ohne HTML<\/b>/);

  // Saving works from the preview as well.
  await page.getByRole('button', { name: 'Speichern' }).press('Enter');
  await page.getByText('Die Seite ist gespeichert.').waitFor();

  // An unsaved change makes "Abbrechen" ask first; Escape keeps editing.
  await page.getByRole('button', { name: 'Schreiben' }).press('Enter');
  await page.getByLabel('Titel').fill('Netzwerk, Strom und mehr');
  await page.getByText('Es gibt ungespeicherte Änderungen.').waitFor();
  await page.getByRole('button', { name: 'Abbrechen' }).press('Enter');
  const warning = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  await warning.waitFor();
  await page.keyboard.press('Escape');
  await warning.waitFor({ state: 'hidden' });
  assert.equal(await page.getByLabel('Titel').inputValue(), 'Netzwerk, Strom und mehr');

  // Back to the saved text, "Abbrechen" leaves without asking.
  await page.getByLabel('Titel').fill('Netzwerk und Strom');
  await Promise.all([page.waitForURL('**/admin/pages'), page.getByRole('button', { name: 'Abbrechen' }).press('Enter')]);
  const row = page.getByRole('row').filter({ hasText: 'Netzwerk und Strom' });
  await row.waitFor();
  assert.match(await row.innerText(), /Admin/);
  assert.match(await row.innerText(), /Nicht in der Navigation/);

  // Add to the navigation, open the page through the menu and check the rendered list.
  const menuEntry = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Netzwerk und Strom' });
  assert.equal(await menuEntry.count(), 0);
  await openRowMenu(page, 'Netzwerk und Strom');
  await Promise.all([
    page.waitForURL('**/admin/pages?navigation=saved*'),
    page.getByRole('button', { name: /In Navigation aufnehmen/ }).press('Enter'),
  ]);
  assert.equal(await menuEntry.count(), 1);
  await Promise.all([page.waitForURL('**/pages/*'), menuEntry.press('Enter')]);
  assert.equal(await page.locator('.content-body ul > li').count(), 2);
  assert.equal(await page.locator('.content-body b').count(), 0);

  // Edit from the detail page leads to the admin editor, then delete with confirmation.
  await Promise.all([page.waitForURL('**/admin/pages/*/edit'), page.getByRole('main').getByRole('link', { name: 'Bearbeiten', exact: true }).press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/pages'), page.getByRole('button', { name: 'Abbrechen' }).press('Enter')]);
  await openRowMenu(page, 'Netzwerk und Strom');
  const remove = page.getByRole('button', { name: 'Löschen: Netzwerk und Strom' });
  await remove.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Seite löschen' });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Endgültig löschen' }).press('Enter');
  await dialog.getByRole('status').waitFor();
  await dialog.getByRole('button', { name: 'Schließen' }).press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  await page.getByText('Es gibt noch keine Seiten.').waitFor();
  assert.equal(await menuEntry.count(), 0);
  await page.reload();
  assert.equal(await menuEntry.count(), 0);
});
