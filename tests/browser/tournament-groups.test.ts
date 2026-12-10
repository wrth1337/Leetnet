import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Gruppen-1';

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
const openTournament = async (page: Page, title: string) => {
  await openList(page);
  await Promise.all([page.waitForURL(/\/tournaments\/\d+$/), page.getByRole('link', { name: title }).click()]);
};

test('Eine Gruppenphase wird angelegt, gespielt und führt in den Turnierbaum.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  const players = ['Anna', 'Ben', 'Cleo', 'Dora', 'Emil', 'Finn'];
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ${players.map((name) => `('${name}', '${name}', 'Test', '${hash}')`).join(', ')};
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

  // Created through the visible way, with the system chosen in the form.
  const admin = await open('Admin', 'Admin-Test-123');
  await openList(admin);
  await Promise.all([
    admin.waitForURL('**/tournaments/new'),
    (await interactive(admin.getByRole('link', { name: 'Turnier anlegen' }))).click(),
  ]);
  await (await interactive(admin.getByRole('combobox', { name: 'Turniersystem' }))).click();
  await admin.getByRole('option', { name: 'Gruppenphase mit K.-o.' }).click();
  await admin.getByRole('combobox', { name: 'Aus jeder Gruppe kommt weiter' }).click();
  await admin.getByRole('option', { name: 'Der Erste' }).click();
  await admin.getByLabel('Titel').fill('Tischtennis');
  await admin.getByLabel('Höchstzahl der Teilnehmer').fill('6');
  await admin.getByLabel('Beginn').fill(toBerlinLocalInput(new Date(Date.now() + 7_200_000)));
  await Promise.all([admin.waitForURL(/\/tournaments\/\d+$/), admin.getByRole('button', { name: 'Anlegen' }).click()]);
  await installation.sql(`
    INSERT INTO tournament_entries (tournament_id, entry_kind, account_id)
      SELECT t.id, 'solo', a.id FROM tournaments t, accounts a WHERE a.nickname <> 'Admin';
  `);
  await admin.reload();
  await (await interactive(admin.getByRole('button', { name: 'Anmeldung schließen' }))).click();
  await admin.getByRole('dialog', { name: 'Anmeldung schließen' }).getByRole('button', { name: 'Anmeldung schließen' }).click();
  await admin.getByRole('button', { name: 'Auslosen', exact: true }).click();
  await admin.waitForURL('**/groups');
  await admin.getByRole('region', { name: 'Setzliste' }).getByText('Gruppe B').first().waitFor();
  await admin.getByRole('button', { name: 'Starten', exact: true }).click();
  await admin.getByRole('dialog', { name: 'Turnier starten' }).getByRole('button', { name: 'Starten' }).click();
  await admin.getByRole('table', { name: 'Gruppe B' }).waitFor();

  // A spectator on a narrow screen sees where the places of the tree come from.
  const anna = await open('Anna', password, 390);
  await openTournament(anna, 'Tischtennis');
  await anna.getByRole('table', { name: 'Gruppe A' }).waitFor();
  assert.equal(await anna.getByRole('columnheader', { name: 'Siege' }).count(), 0, 'left out on narrow screens');
  const annaTabs = anna.getByRole('navigation', { name: 'Turnier', exact: true });
  await Promise.all([anna.waitForURL('**/bracket'), (await interactive(annaTabs.getByRole('link', { name: 'Turnierbaum' }))).click()]);
  await anna.getByText('1. Gruppe A').waitFor();
  // A mark that a reload would remove.
  await anna.evaluate(() => { document.body.dataset.notReloaded = 'yes'; });

  // All group matches through the detail panel: the name that comes first in the alphabet wins.
  const rows = admin.locator('a.group-match');
  assert.equal(await rows.count(), 6);
  for (let index = 0; index < 6; index++) {
    await rows.nth(index).click();
    const form = admin.getByRole('form', { name: 'Ergebnis eintragen' });
    await form.waitFor();
    const [home, away] = (await form.locator('label').allInnerTexts()) as [string, string];
    const homeWins = home.localeCompare(away) < 0;
    await form.getByRole('spinbutton', { name: home }).fill(homeWins ? '2' : '0');
    await form.getByRole('spinbutton', { name: away }).fill(homeWins ? '0' : '2');
    await form.getByRole('button', { name: 'Ergebnis eintragen' }).click();
    await admin.getByRole('form', { name: 'Ergebnis korrigieren' }).waitFor();
  }

  const winners = (await installation.sql(`
    SELECT string_agg(first, ',' ORDER BY group_number) FROM (
      SELECT e.group_number, min(a.nickname) AS first FROM tournament_entries e
      JOIN accounts a ON a.id = e.account_id GROUP BY e.group_number) winners
  `)).split(',');
  await admin.getByRole('button', { name: 'K.-o.-Phase starten' }).click();
  await Promise.all([
    admin.waitForURL('**/bracket'),
    admin.getByRole('dialog', { name: 'K.-o.-Phase starten' }).getByRole('button', { name: 'K.-o.-Phase starten' }).click(),
  ]);
  const final = admin.getByRole('group', { name: 'Turnierbaum' }).getByRole('link', { name: /^Spiel 7 / });
  for (const winner of winners) await final.filter({ hasText: winner }).waitFor();

  for (const winner of winners) {
    await anna.getByRole('group', { name: 'Turnierbaum' }).getByRole('link', { name: new RegExp(winner) }).waitFor();
  }
  assert.equal(await anna.evaluate(() => document.body.dataset.notReloaded), 'yes');
});
