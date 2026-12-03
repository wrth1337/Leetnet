import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openUserMenuEntry } from '../fixtures/user-menu';

test('Die Formatierungshilfe öffnet sich per Tastatur, der Zeichenzähler läuft mit und die Seite lässt sich speichern.', async (t) => {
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
  const adminNavigation = page.getByRole('navigation', { name: 'Verwaltung' });
  await Promise.all([page.waitForURL('**/admin/pages'), adminNavigation.getByRole('link', { name: 'Seiten' }).press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/pages/new'), page.getByRole('link', { name: 'Neue Seite' }).press('Enter')]);

  // The help is closed at first and opens with the keyboard.
  const help = page.getByRole('table').filter({ hasText: 'Du schreibst' });
  assert.equal(await help.isVisible(), false);
  await page.locator('summary', { hasText: 'Formatierungshilfe' }).press('Enter');
  await help.waitFor();
  assert.match(await help.innerText(), /## Überschrift/);

  // The counter sits below the field, aligned to its right edge, and follows the text.
  const field = page.getByLabel('Text', { exact: true });
  await page.getByText('0 / 20.000 Zeichen').waitFor();
  await field.fill('Zeile eins\nZeile zwei');
  const counter = page.getByText('21 / 20.000 Zeichen');
  const [fieldBox, counterBox] = [(await field.boundingBox())!, (await counter.boundingBox())!];
  assert.ok(counterBox.y >= fieldBox.y + fieldBox.height);
  assert.ok(Math.abs(counterBox.x + counterBox.width - (fieldBox.x + fieldBox.width)) <= 1);
  assert.equal(await counter.evaluate((element) => getComputedStyle(element).textAlign), 'right');

  // The status has its own line above the actions; "Speichern" is the primary button on the right.
  await page.getByLabel('Titel').fill('Hausordnung');
  const status = page.getByText('Es gibt ungespeicherte Änderungen.');
  const save = page.getByRole('button', { name: 'Speichern' });
  const cancel = page.getByRole('button', { name: 'Abbrechen' });
  const [statusBox, saveBox, cancelBox] = [(await status.boundingBox())!, (await save.boundingBox())!, (await cancel.boundingBox())!];
  assert.ok(statusBox.y + statusBox.height <= saveBox.y);
  assert.equal(saveBox.y, cancelBox.y);
  assert.ok(cancelBox.x + cancelBox.width <= saveBox.x);
  const background = (element: Element) => getComputedStyle(element).backgroundColor;
  assert.notEqual(await save.evaluate(background), await cancel.evaluate(background));

  await save.press('Enter');
  await page.getByText('Die Seite ist gespeichert.').waitFor();
  await Promise.all([page.waitForURL('**/admin/pages'), adminNavigation.getByRole('link', { name: 'Seiten' }).press('Enter')]);
  await page.getByRole('row').filter({ hasText: 'Hausordnung' }).waitFor();

  // Announcements use the same editor footer.
  await Promise.all([page.waitForURL('**/admin/announcements'), adminNavigation.getByRole('link', { name: 'Ankündigungen' }).press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/announcements/new'), page.getByRole('link', { name: 'Neue Ankündigung' }).press('Enter')]);
  await page.locator('summary', { hasText: 'Formatierungshilfe' }).press('Enter');
  await help.waitFor();
  await page.getByText('0 / 20.000 Zeichen').waitFor();
});
