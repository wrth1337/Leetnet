import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openAdminArea } from '../fixtures/user-menu';
import { openRowMenu } from '../fixtures/row-menu';

test('Ein Admin legt eine Ankündigung an, nimmt sie zurück, veröffentlicht sie erneut und löscht sie.', async (t) => {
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
    page.waitForURL('**/admin/announcements'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Ankündigungen' }).press('Enter'),
  ]);
  const active = page.getByRole('region', { name: 'Aktive Ankündigungen' });
  const withdrawn = page.getByRole('region', { name: 'Zurückgenommen' });
  await active.getByText('Es gibt keine aktive Ankündigung.').waitFor();
  await withdrawn.getByText('Es gibt keine zurückgenommene Ankündigung.').waitFor();

  // The shared editor opens inside the admin area from the visible button.
  await Promise.all([page.waitForURL('**/admin/announcements/new'), page.getByRole('link', { name: 'Neue Ankündigung' }).press('Enter')]);
  assert.equal(await page.getByRole('navigation', { name: 'Verwaltung' }).count(), 1);
  await page.getByLabel('Titel').fill('Pizza bis 19 Uhr bestellen');
  await page.getByLabel('Text', { exact: true }).fill('Bestellung in der **Küche** abgeben.');
  await page.getByRole('button', { name: 'Speichern' }).press('Enter');
  await page.getByText('Die Ankündigung ist gespeichert.').waitFor();
  await Promise.all([page.waitForURL('**/admin/announcements'), page.getByRole('button', { name: 'Abbrechen' }).press('Enter')]);
  const activeRow = active.getByRole('row').filter({ hasText: 'Pizza bis 19 Uhr bestellen' });
  await activeRow.waitFor();
  assert.match(await activeRow.innerText(), /Admin/);

  // The home page highlights it while it is active.
  const onHome = async () => page.goto(origin).then(() => page.getByRole('region', { name: 'Ankündigungen' }).getByText('Pizza bis 19 Uhr bestellen').count());
  assert.equal(await onHome(), 1);

  // Withdrawing moves the row to "Zurückgenommen" and removes it from the home page.
  await page.goto(`${origin}/admin/announcements`);
  await openRowMenu(page, 'Pizza bis 19 Uhr bestellen');
  await Promise.all([
    page.waitForURL('**/admin/announcements?change=saved*'),
    page.getByRole('button', { name: /Zurücknehmen/ }).press('Enter'),
  ]);
  await page.getByText('Die Änderung wurde gespeichert.').waitFor();
  await withdrawn.getByRole('row').filter({ hasText: 'Pizza bis 19 Uhr bestellen' }).waitFor();
  assert.equal(await active.getByRole('row').filter({ hasText: 'Pizza bis 19 Uhr bestellen' }).count(), 0);
  assert.equal(await onHome(), 0);

  // Publishing again returns it to the active list and to the home page.
  await page.goto(`${origin}/admin/announcements`);
  await openRowMenu(page, 'Pizza bis 19 Uhr bestellen');
  await Promise.all([
    page.waitForURL('**/admin/announcements?change=saved*'),
    page.getByRole('button', { name: /Erneut veröffentlichen/ }).press('Enter'),
  ]);
  await activeRow.waitFor();
  assert.equal(await onHome(), 1);

  // Edit from the list, then delete with confirmation.
  await page.goto(`${origin}/admin/announcements`);
  await openRowMenu(page, 'Pizza bis 19 Uhr bestellen');
  await Promise.all([page.waitForURL('**/admin/announcements/*/edit'), page.getByRole('link', { name: 'Bearbeiten: Pizza bis 19 Uhr bestellen' }).press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/announcements'), page.getByRole('button', { name: 'Abbrechen' }).press('Enter')]);
  await openRowMenu(page, 'Pizza bis 19 Uhr bestellen');
  await page.getByRole('button', { name: 'Löschen: Pizza bis 19 Uhr bestellen' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Ankündigung löschen' });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Endgültig löschen' }).press('Enter');
  await dialog.getByRole('status').waitFor();
  await dialog.getByRole('button', { name: 'Schließen' }).press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  await active.getByText('Es gibt keine aktive Ankündigung.').waitFor();
  await withdrawn.getByText('Es gibt keine zurückgenommene Ankündigung.').waitFor();
});

test('Eine lange Ankündigungsliste zeigt zuerst 50 Zeilen und ergänzt sie auf Knopfdruck.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await sql(`
    INSERT INTO announcements (author_id, title, body, created_at)
      SELECT a.id, 'Meldung ' || lpad(n::text, 3, '0'), 'Text', TIMESTAMPTZ '2026-01-01 10:00:00+00' + n * interval '1 minute'
      FROM accounts a, generate_series(1, 70) n WHERE a.nickname = 'Admin'`);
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
    page.waitForURL('**/admin/announcements'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Ankündigungen' }).press('Enter'),
  ]);
  const active = page.getByRole('region', { name: 'Aktive Ankündigungen' });
  const rows = active.getByRole('rowheader');
  assert.equal(await rows.count(), 50);
  assert.equal(await rows.first().innerText(), 'Meldung 070');

  const more = active.getByRole('button', { name: '20 weitere anzeigen (20 ausgeblendet)' });
  await more.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#admin-announcements-active tbody tr').length === 70);
  assert.equal(await rows.last().innerText(), 'Meldung 001');
  assert.equal(await active.getByRole('button', { name: /weitere anzeigen/ }).count(), 0);
});
