import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Turnier-1';

async function signIn(page: Page, origin: string, nickname: string, secret: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(secret);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

const openTournament = async (page: Page, title: string) => {
  await openSidebar(page);
  const link = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Turniere', exact: true });
  await Promise.all([page.waitForURL('**/tournaments'), (await interactive(link)).click()]);
  await Promise.all([page.waitForURL(/\/tournaments\/\d+$/), page.getByRole('link', { name: title }).click()]);
};

test('Ausgelost, gestartet und ein Ergebnis eingetragen: der Sieger rückt bei Zuschauern ohne Neuladen vor.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  const players = ['Anna', 'Ben', 'Cleo', 'Dora'];
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ${players.map((name) => `('${name}', '${name}', 'Test', '${hash}')`).join(', ')};
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, created_by)
      SELECT 'Kicker', 'knockout', 8, now() + interval '2 hours', now() - interval '1 minute', id
      FROM accounts WHERE nickname = 'Admin';
    INSERT INTO tournament_entries (tournament_id, entry_kind, account_id)
      SELECT t.id, 'solo', a.id FROM tournaments t, accounts a WHERE a.nickname <> 'Admin';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, secret: string, width = 1280) => {
    const page = await (await browser.newContext({ viewport: { width, height: 800 } })).newPage();
    await signIn(page, origin, nickname, secret);
    return page;
  };

  const admin = await open('Admin', 'Admin-Test-123');
  await openTournament(admin, 'Kicker');
  await (await interactive(admin.getByRole('button', { name: 'Auslosen', exact: true }))).click();
  await admin.waitForURL('**/bracket');
  const seeding = admin.getByRole('region', { name: 'Setzliste' });
  await seeding.getByRole('listitem').nth(3).waitFor();
  // The tooltips of the buttons are part of a row's text, so only the name is read.
  const names = () => seeding.locator('.tournament-row-text').allInnerTexts();

  // The order is changed with the keyboard alone.
  const before = await names();
  await seeding.getByRole('button', { name: `${before[1]} nach oben` }).press('Enter');
  await seeding.getByRole('listitem').first().filter({ hasText: before[1] }).waitFor();
  const order = await names();
  assert.deepEqual(order, [before[1], before[0], before[2], before[3]]);

  // Before the start others see nothing of the draw.
  const anna = await open('Anna', password, 390);
  await openTournament(anna, 'Kicker');
  const annaTabs = anna.getByRole('navigation', { name: 'Turnier', exact: true });
  await Promise.all([anna.waitForURL('**/bracket'), (await interactive(annaTabs.getByRole('link', { name: 'Turnierbaum' }))).click()]);
  await anna.getByText('Der Turnierbaum erscheint mit dem Start.').waitFor();
  // A mark that a reload would remove.
  await anna.evaluate(() => { document.body.dataset.notReloaded = 'yes'; });

  await admin.getByRole('button', { name: 'Starten', exact: true }).click();
  await admin.getByRole('dialog', { name: 'Turnier starten' }).getByRole('button', { name: 'Starten' }).click();
  const tree = admin.getByRole('group', { name: 'Turnierbaum' });
  await tree.getByRole('link', { name: /^Spiel 1 / }).waitFor();

  // The narrow screen shows one round at a time, with where the winner goes.
  await anna.getByRole('group', { name: 'Runde' }).getByRole('button', { name: 'Halbfinale' }).waitFor();
  await anna.getByText('Sieger ins Finale').first().waitFor();
  assert.equal(await anna.getByRole('heading', { name: 'Finale', exact: true }).isVisible(), false);

  // The first semi-final pairs seeds 1 and 4.
  await tree.getByRole('link', { name: /^Spiel 1 / }).click();
  await admin.waitForURL('**/bracket?match=*');
  const panel = admin.getByRole('complementary', { name: /Details: Spiel 1/ });
  await panel.getByLabel(order[0]!, { exact: true }).fill('1');
  await panel.getByLabel(order[3]!, { exact: true }).fill('1');
  await panel.getByRole('button', { name: 'Ergebnis eintragen' }).click();
  await panel.getByRole('alert').filter({ hasText: 'Ein Unentschieden ist im K.-o. nicht möglich.' }).waitFor();
  await panel.getByLabel(order[0]!, { exact: true }).fill('2');
  await panel.getByRole('button', { name: 'Ergebnis eintragen' }).click();
  await panel.getByText('2 : 1').waitFor();

  await anna.getByRole('group', { name: 'Runde' }).getByRole('button', { name: 'Finale', exact: true }).click();
  await anna.getByRole('region', { name: 'Finale' }).getByRole('link', { name: new RegExp(order[0]!) }).waitFor();
  assert.equal(await anna.evaluate(() => document.body.dataset.notReloaded), 'yes');
  assert.ok(await anna.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scrolling');

  // On the narrow screen a match is a view of its own, and "Zurück" returns to the tree.
  await anna.getByRole('region', { name: 'Finale' }).getByRole('link').click();
  await anna.getByRole('complementary', { name: /Details: Spiel 3/ }).waitFor();
  assert.equal(await anna.getByRole('button', { name: 'Ergebnis eintragen' }).count(), 0);
  await anna.getByRole('link', { name: 'Zurück' }).click();
  await anna.getByRole('region', { name: 'Finale' }).getByRole('link').waitFor();
  assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
});
