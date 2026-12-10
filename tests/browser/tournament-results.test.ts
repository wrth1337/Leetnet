import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Ergebnis-1';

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

test('Ein Spieler meldet, die Gegenseite bestätigt über die Glocke, und bei Widerspruch entscheidet die Leitung.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  // Seeds in this order: the semi-finals are Anna against Dora and Ben against Cleo.
  const players = ['Anna', 'Ben', 'Cleo', 'Dora'];
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ${players.map((name) => `('${name}', '${name}', 'Test', '${hash}')`).join(', ')};
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, drawn_entries, started_at, created_by)
      SELECT 'Kicker', 'knockout', 4, now(), now() - interval '1 minute', 4, now(), id FROM accounts WHERE nickname = 'Admin';
    INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed)
      SELECT t.id, 'solo', a.id, array_position(ARRAY['Anna', 'Ben', 'Cleo', 'Dora'], a.nickname)
      FROM tournaments t, accounts a WHERE a.nickname <> 'Admin';
    INSERT INTO tournament_matches (tournament_id, round, position, home_entry_id, away_entry_id)
      SELECT t.id, v.round, v.position,
        (SELECT id FROM tournament_entries WHERE seed = v.home), (SELECT id FROM tournament_entries WHERE seed = v.away)
      FROM tournaments t, (VALUES (1, 0, 1, 4), (1, 1, 2, 3), (2, 0, NULL::int, NULL::int)) AS v(round, position, home, away);
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, secret = password, width = 1280) => {
    const page = await (await browser.newContext({ viewport: { width, height: 800 } })).newPage();
    await signIn(page, origin, nickname, secret);
    return page;
  };
  const bar = (page: Page) => page.getByRole('region', { name: 'Dein Spiel' });
  const panel = (page: Page, match: number) => page.getByRole('complementary', { name: new RegExp(`Details: Spiel ${match}:`) });

  const dora = await open('Dora', password, 390);
  const anna = await open('Anna');
  await openTournament(anna, 'Kicker');
  await bar(anna).getByText('Du spielst gegen Dora.').waitFor();
  await (await interactive(bar(anna).getByRole('link', { name: 'Ergebnis melden' }))).press('Enter');
  await panel(anna, 1).getByLabel('Anna', { exact: true }).fill('10');
  await panel(anna, 1).getByLabel('Dora', { exact: true }).fill('7');
  // With the own match open the action is in the panel and the bar is gone.
  assert.equal(await bar(anna).count(), 0);
  await panel(anna, 1).getByRole('button', { name: 'Ergebnis melden' }).click();
  await panel(anna, 1).getByText('Die Gegenseite muss das Ergebnis noch bestätigen.').waitFor();
  // A mark that a reload would remove.
  await anna.evaluate(() => { document.body.dataset.notReloaded = 'yes'; });

  // Dora learns of it from the bell and confirms.
  await (await interactive(dora.getByRole('button', { name: 'Benachrichtigungen, 1 neu' }))).press('Enter');
  await Promise.all([
    dora.waitForURL(/\/bracket\?match=\d+$/),
    dora.getByRole('link', { name: /Ergebnis bestätigen: Anna 10 : 7 Dora/ }).click(),
  ]);
  await (await interactive(panel(dora, 1).getByRole('button', { name: 'Bestätigen', exact: true }))).press('Enter');
  await panel(dora, 1).getByText('Beendet').waitFor();
  await dora.getByRole('button', { name: 'Benachrichtigungen', exact: true }).waitFor();
  assert.ok(await dora.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scrolling');

  // Anna sees herself in the final without reloading.
  const final = anna.getByRole('region', { name: 'Finale', exact: true }).getByRole('link');
  await final.filter({ hasText: 'Anna' }).waitFor();
  assert.equal(await anna.evaluate(() => document.body.dataset.notReloaded), 'yes');

  // Ben reports, Cleo disputes with a reason.
  const ben = await open('Ben');
  await openTournament(ben, 'Kicker');
  await (await interactive(bar(ben).getByRole('link', { name: 'Ergebnis melden' }))).click();
  await panel(ben, 2).getByLabel('Ben', { exact: true }).fill('3');
  await panel(ben, 2).getByLabel('Cleo', { exact: true }).fill('1');
  await panel(ben, 2).getByRole('button', { name: 'Ergebnis melden' }).click();
  await panel(ben, 2).getByText('Gemeldet', { exact: true }).first().waitFor();
  const cleo = await open('Cleo');
  await openTournament(cleo, 'Kicker');
  await (await interactive(bar(cleo).getByRole('link', { name: 'Ergebnis bestätigen' }))).click();
  await panel(cleo, 2).getByRole('button', { name: 'Widersprechen' }).click();
  const dialog = cleo.getByRole('dialog', { name: 'Ergebnis widersprechen' });
  await dialog.getByLabel('Begründung (optional)').fill('Es stand 1:3.');
  await dialog.getByLabel('Begründung (optional)').press('Enter');
  await panel(cleo, 2).getByText('„Es stand 1:3.“').waitFor();

  // The leader is told above the tournament, follows it to the match and decides.
  const admin = await open('Admin', 'Admin-Test-123');
  await openTournament(admin, 'Kicker');
  await (await interactive(admin.getByRole('link', { name: '1 Ergebnis wartet auf dich' }))).click();
  await panel(admin, 2).getByLabel('Ben', { exact: true }).fill('1');
  await panel(admin, 2).getByLabel('Cleo', { exact: true }).fill('3');
  await panel(admin, 2).getByRole('button', { name: 'Ergebnis eintragen' }).click();
  await panel(admin, 2).getByText('Beendet').waitFor();
  await admin.getByRole('link', { name: '1 Ergebnis wartet auf dich' }).waitFor({ state: 'detached' });
  await final.filter({ hasText: 'Cleo' }).waitFor();
});
