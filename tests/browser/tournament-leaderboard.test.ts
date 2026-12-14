import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Rangliste-1';

async function signIn(page: Page, origin: string, nickname: string, secret: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(secret);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

const openList = async (page: Page) => {
  await openSidebar(page);
  const link = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Turniere', exact: true });
  await Promise.all([page.waitForURL('**/tournaments'), (await interactive(link)).click()]);
};

test('An attempt is reported, confirmed by the tournament direction and listed on the leaderboard.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Anna', 'Anna', 'Test', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, secret: string, width = 1280) => {
    const page = await (await browser.newContext({ viewport: { width, height: 800 } })).newPage();
    await signIn(page, origin, nickname, secret);
    return page;
  };

  // Created through the visible way.
  const admin = await open('Admin', 'Admin-Test-123');
  await openList(admin);
  await Promise.all([
    admin.waitForURL('**/tournaments/new'),
    (await interactive(admin.getByRole('link', { name: 'Turnier anlegen' }).first())).click(),
  ]);
  await (await interactive(admin.getByRole('combobox', { name: 'Turniersystem' }))).click();
  await admin.getByRole('option', { name: 'Rangliste' }).click();
  await admin.getByRole('combobox', { name: 'Wertung' }).click();
  await admin.getByRole('option', { name: /^Zeit/ }).click();
  await admin.getByLabel('Titel').fill('Riesen-Jenga');
  await admin.getByLabel('Beginn').fill(toBerlinLocalInput(new Date(Date.now() - 60_000)));
  await Promise.all([admin.waitForURL(/\/tournaments\/\d+$/), admin.getByRole('button', { name: 'Anlegen' }).click()]);
  await admin.getByRole('table', { name: 'Rangliste' }).or(admin.getByText('Noch niemand angemeldet.')).first().waitFor();

  // Anna finds it under "Turniere", signs up and reports an attempt on a narrow screen.
  const anna = await open('Anna', password, 390);
  await openList(anna);
  await Promise.all([anna.waitForURL(/\/tournaments\/\d+$/), anna.getByRole('link', { name: 'Riesen-Jenga' }).click()]);
  await Promise.all([
    anna.waitForURL('**/info'),
    (await interactive(anna.getByRole('link', { name: 'Zur Anmeldung' }))).click(),
  ]);
  await (await interactive(anna.getByRole('button', { name: 'Anmelden', exact: true }))).click();
  await anna.getByText('Du bist angemeldet.').waitFor();
  const tabs = anna.getByRole('navigation', { name: 'Turnier', exact: true });
  await Promise.all([anna.waitForURL('**/leaderboard'), tabs.getByRole('link', { name: 'Rangliste' }).click()]);
  await (await interactive(anna.getByRole('button', { name: 'Versuch melden' }))).click();
  const dialog = anna.getByRole('dialog', { name: 'Versuch melden' });
  await dialog.getByLabel('Zeit (m:ss,hh)').fill('65');
  await dialog.getByRole('button', { name: 'Melden' }).click();
  await dialog.getByText(/Gib Punkte/).waitFor();
  await dialog.getByLabel('Zeit (m:ss,hh)').fill('1:05,30');
  await dialog.getByRole('button', { name: 'Melden' }).click();
  await anna.getByText('1 Versuch wartet auf die Bestätigung der Turnierleitung.').waitFor();
  // A mark that a reload would remove.
  await anna.evaluate(() => { document.body.dataset.notReloaded = 'yes'; });

  // The leader is told above the tournament and confirms it.
  await (await interactive(admin.getByRole('link', { name: '1 Ergebnis wartet auf dich' }))).click();
  await admin.getByRole('button', { name: '1:05,30 von Anna bestätigen' }).click();
  await admin.getByRole('list', { name: 'Versuche' }).getByText('Gültig').waitFor();

  await anna.getByText('Dein bester Wert: 1:05,30 · Platz 1').waitFor();
  assert.equal(await anna.evaluate(() => document.body.dataset.notReloaded), 'yes');

  await admin.getByRole('button', { name: 'Rangliste abschließen' }).click();
  await admin.getByRole('dialog', { name: 'Rangliste abschließen' }).getByRole('button', { name: 'Abschließen' }).click();
  await anna.getByText('Dein Ergebnis: 1. Platz').waitFor();
});
