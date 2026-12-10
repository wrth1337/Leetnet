import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

const openTournaments = async (page: Page) => {
  await openSidebar(page);
  const link = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Turniere', exact: true });
  await Promise.all([page.waitForURL('**/tournaments'), (await interactive(link)).click()]);
};

test('Ein Team wird gegründet, lädt ein, und die Einladung wird über die Glocke angenommen.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Team-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Kapitän', '${hash}'), ('Bert', 'Bert', 'Spieler', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, password: string, width = 1280) => {
    const page = await (await browser.newContext({ viewport: { width, height: 800 } })).newPage();
    await signIn(page, origin, nickname, password);
    return page;
  };

  // The leader sets up a tournament for teams of two.
  const admin = await open('Admin', 'Admin-Test-123');
  await openTournaments(admin);
  await Promise.all([
    admin.waitForURL('**/tournaments/new'),
    (await interactive(admin.getByRole('link', { name: 'Turnier anlegen' }))).click(),
  ]);
  await (await interactive(admin.getByRole('button', { name: 'Anlegen', exact: true }))).waitFor();
  await admin.getByLabel('Titel').fill('Kicker');
  await admin.getByRole('combobox', { name: 'Teilnahme' }).click();
  await admin.getByRole('option', { name: 'Teams' }).click();
  await admin.getByLabel('Spieler je Team').fill('2');
  await admin.getByLabel('Höchstzahl der Teams').fill('8');
  await admin.getByLabel('Beginn').fill(toBerlinLocalInput(new Date(Date.now() + 24 * 3_600_000)));
  await Promise.all([
    admin.waitForURL(/\/tournaments\/\d+$/),
    admin.getByRole('button', { name: 'Anlegen', exact: true }).click(),
  ]);

  // Anna founds a team through "Dein Team" and invites Bert.
  const anna = await open('Anna', 'Passwort-Team-1');
  await openTournaments(anna);
  await Promise.all([anna.waitForURL(/\/tournaments\/\d+$/), anna.getByRole('link', { name: 'Kicker' }).click()]);
  const card = anna.getByRole('region', { name: 'Dein Team' });
  await (await interactive(card.getByRole('button', { name: 'Team gründen' }))).press('Enter');
  const founding = anna.getByRole('dialog', { name: 'Team gründen' });
  await founding.getByLabel('Name des Teams').fill('Null Pointer');
  await founding.getByRole('button', { name: 'Team gründen' }).click();
  await card.getByText('1 von 2 Spielern · noch nicht angemeldet').waitFor();
  await card.getByRole('button', { name: 'Einladen' }).click();
  const inviting = anna.getByRole('dialog', { name: 'Ins Team einladen' });
  await inviting.getByLabel('Personen suchen').fill('ber');
  await inviting.getByRole('button', { name: 'Bert einladen' }).click();
  await inviting.getByText('Bert wurde eingeladen.').waitFor();
  await inviting.getByRole('button', { name: 'Schließen' }).last().click();
  await card.getByRole('button', { name: 'Einladung an Bert zurückziehen' }).waitFor();
  await anna.evaluate(() => { document.body.dataset.notReloaded = 'yes'; });

  // Bert, on a narrow screen, finds the invitation in the bell and accepts it.
  const bert = await open('Bert', 'Passwort-Team-1', 390);
  await openSidebar(bert);
  await (await interactive(bert.getByRole('button', { name: 'Benachrichtigungen, 1 neu' }))).press('Enter');
  await Promise.all([
    bert.waitForURL(/\/tournaments\/\d+$/),
    bert.getByRole('link', { name: /Anna lädt dich ins Team Null Pointer ein/ }).click(),
  ]);
  await (await interactive(bert.getByRole('button', { name: 'Einladung von Null Pointer annehmen' }))).click();
  const joined = bert.getByRole('region', { name: 'Dein Team' });
  await joined.getByRole('button', { name: 'Team verlassen' }).waitFor();
  assert.ok(await bert.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

  // Anna sees him without reloading; the team now holds its place.
  await card.getByRole('list', { name: 'Mitglieder von Null Pointer' }).getByRole('link', { name: 'Bert' }).waitFor();
  await card.getByText('Angemeldet', { exact: true }).waitFor();
  await anna.getByText('1/8 Teams').waitFor();
  assert.equal(await anna.evaluate(() => document.body.dataset.notReloaded), 'yes');

  // The tab lists the team; leaving asks first and says what it costs.
  const tabs = bert.getByRole('navigation', { name: 'Turnier', exact: true });
  await Promise.all([bert.waitForURL('**/participants'), tabs.getByRole('link', { name: 'Teams' }).click()]);
  await bert.getByRole('heading', { level: 2, name: 'Null Pointer' }).waitFor();
  assert.ok(await bert.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await Promise.all([bert.waitForURL('**/info'), tabs.getByRole('link', { name: 'Infos und Regeln' }).click()]);
  await joined.getByRole('button', { name: 'Team verlassen' }).click();
  const leaving = bert.getByRole('dialog', { name: 'Team verlassen' });
  await leaving.getByText(/verliert seine Stelle/).waitFor();
  await leaving.getByRole('button', { name: 'Verlassen' }).click();
  await joined.getByRole('button', { name: 'Team gründen' }).waitFor();
  await card.getByText('1 von 2 Spielern · noch nicht angemeldet').waitFor();

  // An invitation leaves the bell when the registration deadline passes, without anything else happening.
  await openTournaments(bert);
  await installation.sql(`UPDATE tournaments SET registration_closes_at = now() + interval '8 seconds'`);
  await card.getByRole('button', { name: 'Einladen' }).click();
  await anna.getByRole('dialog', { name: 'Ins Team einladen' }).getByRole('button', { name: 'Bert einladen' }).click();
  await openSidebar(bert);
  await bert.getByRole('button', { name: 'Benachrichtigungen, 1 neu' }).waitFor();
  await bert.getByRole('button', { name: 'Benachrichtigungen', exact: true }).waitFor({ timeout: 20_000 });
});
