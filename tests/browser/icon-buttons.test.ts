import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive, openAdminArea } from '../fixtures/user-menu';
import { openRowMenu } from '../fixtures/row-menu';

test('Every icon button in participants, permissions, pages and announcements has a name and shows it as a tooltip on keyboard focus.', async (t) => {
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
  const navigation = page.getByRole('navigation', { name: 'Verwaltung' });

  // Give every view rows with icon buttons: a participant, a page and an announcement.
  await Promise.all([page.waitForURL('**/admin/participants'), navigation.getByRole('link', { name: 'Teilnehmer' }).press('Enter')]);
  await page.getByRole('button', { name: 'Teilnehmer anlegen' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Teilnehmer anlegen' });
  await dialog.getByLabel('Vorname').fill('Benjamin');
  await dialog.getByLabel('Nachname').fill('Wirth');
  await dialog.getByLabel('Nachname').press('Enter');
  await dialog.getByText('Standardpasswort').waitFor();
  await page.keyboard.press('Escape');
  // Participant actions sit in the detail panel with visible labels and an icon; closing is an icon button.
  const row = await interactive(page.getByRole('list', { name: 'Teilnehmerkonten' }).getByRole('link', { name: /@BWirth/ }));
  await row.press('Enter');
  const details = page.getByRole('complementary', { name: 'Details: Benjamin Wirth' });
  const actions = details.locator('.detail-actions button');
  await actions.first().waitFor();
  assert.deepEqual((await actions.allInnerTexts()).map((text) => text.trim()),
    ['Namen bearbeiten', 'Platz bearbeiten', 'Passwort neu setzen', 'Deaktivieren', 'Konto löschen']);
  assert.equal(await actions.locator('svg.icon[aria-hidden="true"]').count(), 5);
  await expectNamedTooltips(page, 'Teilnehmer', 1);

  await Promise.all([page.waitForURL('**/admin/permissions'), navigation.getByRole('link', { name: 'Rechte' }).press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/permissions/groups'), page.getByRole('navigation', { name: 'Rechte' }).getByRole('link', { name: 'Gruppen' }).press('Enter')]);
  // A custom group offers rename and delete; a default group offers removing members.
  await page.getByRole('button', { name: 'Gruppe anlegen' }).press('Enter');
  const groupDialog = page.getByRole('dialog', { name: 'Gruppe anlegen' });
  await groupDialog.waitFor();
  await page.keyboard.type('Küche');
  await page.keyboard.press('Enter');
  await groupDialog.getByRole('button', { name: 'Gruppe öffnen' }).press('Enter');
  await page.getByRole('heading', { level: 3, name: 'Küche' }).waitFor();
  await expectNamedTooltips(page, 'Rechte (Küche)', 2);
  await page.getByRole('list', { name: 'Gruppen' }).getByRole('link', { name: /^Teilnehmer/ }).click();
  await page.getByRole('heading', { level: 3, name: 'Teilnehmer' }).waitFor();
  await expectNamedTooltips(page, 'Rechte (Teilnehmer)', 1);

  await Promise.all([page.waitForURL('**/admin/pages'), navigation.getByRole('link', { name: 'Seiten' }).press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/pages/new'), page.getByRole('link', { name: 'Seite verfassen' }).press('Enter')]);
  await page.getByLabel('Titel').fill('Netzwerk und Strom');
  await page.getByLabel('Text', { exact: true }).fill('Kabel und Steckdosen.');
  await page.getByRole('button', { name: 'Speichern' }).press('Enter');
  await page.getByText('Die Seite ist gespeichert.').waitFor();
  await Promise.all([page.waitForURL('**/admin/pages'), page.getByRole('button', { name: 'Abbrechen' }).press('Enter')]);
  await expectNamedEntries(page, 'Netzwerk und Strom', ['Bearbeiten', 'In Navigation aufnehmen', 'Löschen']);

  await Promise.all([page.waitForURL('**/admin/announcements'), navigation.getByRole('link', { name: 'Ankündigungen' }).press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/announcements/new'), page.getByRole('link', { name: 'Ankündigung verfassen' }).press('Enter')]);
  await page.getByLabel('Titel').fill('Pizza bis 19 Uhr bestellen');
  await page.getByLabel('Text', { exact: true }).fill('Bestellung in der Küche abgeben.');
  await page.getByRole('button', { name: 'Speichern' }).press('Enter');
  await page.getByText('Die Ankündigung ist gespeichert.').waitFor();
  await Promise.all([page.waitForURL('**/admin/announcements'), page.getByRole('button', { name: 'Abbrechen' }).press('Enter')]);
  await expectNamedEntries(page, 'Pizza bis 19 Uhr bestellen', ['Bearbeiten', 'Zurücknehmen', 'Löschen']);
});

// The actions of a table row sit in its menu; each entry keeps an icon and names the row.
async function expectNamedEntries(page: Page, name: string, labels: string[]) {
  await openRowMenu(page, name);
  const entries = page.locator('main .disclosure-list:not([hidden]) :is(a, button)');
  assert.deepEqual(await entries.evaluateAll((items) => items.map((item) => item.getAttribute('aria-label'))),
    labels.map((label) => `${label}: ${name}`));
  assert.equal(await entries.locator('svg.icon[aria-hidden="true"]').count(), labels.length);
  await page.keyboard.press('Escape');
}

// Focuses every icon button of the open view with the keyboard and checks name, tooltip and icon.
async function expectNamedTooltips(page: Page, view: string, minimum: number) {
  const buttons = page.locator('main .icon-button');
  const count = await buttons.count();
  assert.ok(count >= minimum, `${view}: expected at least ${minimum} icon buttons, found ${count}`);
  for (let index = 0; index < count; index += 1) {
    const button = buttons.nth(index);
    const name = (await button.getAttribute('aria-label'))?.trim();
    assert.ok(name, `${view}: icon button ${index} has no accessible name`);
    assert.equal(await button.locator('svg.icon[aria-hidden="true"]').count(), 1, `${view}: ${name} has no icon`);
    await button.focus();
    const tooltip = page.getByRole('tooltip');
    await tooltip.waitFor();
    assert.equal((await tooltip.innerText()).trim(), name, `${view}: tooltip differs from the name`);
    const box = await tooltip.boundingBox();
    const viewport = page.viewportSize()!;
    assert.ok(box && box.x >= 0 && box.x + box.width <= viewport.width, `${view}: tooltip of ${name} leaves the window`);
    // Escape dismisses the tooltip without moving the focus.
    await page.keyboard.press('Escape');
    assert.equal(await tooltip.count(), 0, `${view}: Escape keeps the tooltip of ${name}`);
    assert.equal(await button.evaluate((element) => element === document.activeElement), true);
  }
}
