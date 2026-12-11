import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive, openAdminArea, openUserMenuEntry } from '../fixtures/user-menu';

test('Ein Admin importiert drei Konten über die Teilnehmerverwaltung und eines meldet sich an.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const signIn = async (nickname: string, password: string) => {
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill(password);
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  };
  await page.goto(origin);
  await signIn('Admin', 'Admin-Test-123');

  // Verwaltung -> Teilnehmer -> "Importieren".
  await openAdminArea(page);
  await Promise.all([
    page.waitForURL('**/admin/participants'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).press('Enter'),
  ]);
  await Promise.all([
    page.waitForURL('**/admin/participants/import'),
    page.getByRole('link', { name: 'Importieren' }).press('Enter'),
  ]);
  await page.getByRole('heading', { level: 1, name: 'Konten importieren' }).waitFor();
  await interactive(page.getByRole('button', { name: 'CSV-Datei wählen' }));

  // A faulty file is shown line by line and cannot be created.
  const text = page.getByLabel('CSV-Text');
  await text.fill('Vorname;Nachname;Platz\nTina;Berger;B12\n;Ohnevorname;\n');
  await page.getByRole('button', { name: 'Vorschau' }).press('Enter');
  const preview = page.getByRole('table', { name: 'Vorschau des Imports' });
  await preview.getByText('Vorname fehlt').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Anlegen' }).isDisabled(), true);
  await page.getByRole('button', { name: 'Zurück' }).press('Enter');
  assert.match(await text.inputValue(), /Ohnevorname/);

  // The same with a corrected file, chosen as a file.
  await page.getByLabel('CSV-Datei', { exact: true }).setInputFiles({
    name: 'konten.csv', mimeType: 'text/csv',
    buffer: Buffer.from('﻿Vorname;Nachname;Platz\r\nTina;Berger;B12\r\nJörg;Müller;B13\r\nMax;Muster;\r\n'),
  });
  await page.waitForFunction(() => document.querySelector('textarea')?.value.includes('Müller'));
  await page.getByRole('button', { name: 'Vorschau' }).press('Enter');
  await page.getByText('3 Konten werden angelegt.').waitFor();
  for (const nickname of ['TBerger', 'JMüller', 'MMuster']) await preview.getByRole('cell', { name: nickname }).waitFor();
  await page.getByRole('button', { name: 'Anlegen' }).press('Enter');

  const created = page.getByRole('table', { name: 'Angelegte Konten' });
  await created.waitFor();
  const password = (await created.getByRole('row', { name: /JMüller/ }).locator('code').nth(1).textContent())!;

  // Print view: one slip per account and nothing else.
  await page.emulateMedia({ media: 'print' });
  const slips = page.locator('.access-slip');
  assert.equal(await slips.count(), 3);
  assert.equal(await slips.nth(1).isVisible(), true);
  assert.match(await slips.nth(1).innerText(), new RegExp(`JMüller[\\s\\S]*${password}[\\s\\S]*B13`));
  assert.equal(await page.locator('.app-sidebar').isVisible(), false);
  assert.equal(await created.isVisible(), false);
  await page.emulateMedia({ media: 'screen' });
  assert.equal(await slips.nth(1).isVisible(), false);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Als CSV speichern' }).press('Enter'),
  ]);
  assert.equal(download.suggestedFilename(), 'zugangsdaten.csv');
  assert.match(await readFile(await download.path(), 'utf8'), new RegExp(`Jörg;Müller;JMüller;${password};B13`));

  // Leaving asks first, because the passwords are not shown again.
  await page.getByRole('link', { name: 'Zur Teilnehmerliste' }).press('Enter');
  const leaving = page.getByRole('dialog', { name: 'Import verlassen' });
  await leaving.waitFor();
  await Promise.all([
    page.waitForURL('**/admin/participants'),
    leaving.getByRole('button', { name: 'Verlassen' }).press('Enter'),
  ]);
  await page.getByRole('list', { name: 'Teilnehmerkonten' }).getByText('@JMüller').waitFor();
  assert.equal(await installation.sql("SELECT count(*) FROM accounts WHERE nickname IN ('TBerger', 'JMüller', 'MMuster')"), '3');

  await openUserMenuEntry(page, 'Abmelden');
  await page.getByLabel('Nickname').waitFor();
  await signIn('JMüller', password);
});
