import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Korrektur-1';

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

test('Ein korrigiertes Ergebnis leert das Finale und bringt den richtigen Teilnehmer hinein.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  const players = ['Anna', 'Ben', 'Cleo', 'Dora'];
  // A tournament of four that is already over: Anna beat Dora and then Ben.
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ${players.map((name) => `('${name}', '${name}', 'Test', '${hash}')`).join(', ')};
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, started_at, created_by)
      SELECT 'Kicker', 'knockout', 4, now(), now() - interval '1 hour', now(), id FROM accounts WHERE nickname = 'Admin';
    INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed)
      SELECT t.id, 'solo', a.id, array_position(ARRAY['Anna', 'Ben', 'Cleo', 'Dora'], a.nickname)
      FROM tournaments t, accounts a WHERE a.nickname <> 'Admin';
    INSERT INTO tournament_matches
      (tournament_id, round, position, home_entry_id, away_entry_id, home_score, away_score, decided_by, decided_at)
      SELECT t.id, m.round, m.position, h.id, a.id, 2, 0, t.created_by, now()
      FROM tournaments t
      CROSS JOIN (VALUES (1, 0, 1, 4), (1, 1, 2, 3), (2, 0, 1, 2)) AS m(round, position, home, away)
      JOIN tournament_entries h ON h.seed = m.home
      JOIN tournament_entries a ON a.seed = m.away;
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, secret: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await signIn(page, origin, nickname, secret);
    await openTournament(page, 'Kicker');
    return page;
  };

  const anna = await open('Anna', password);
  const finale = anna.getByRole('region', { name: 'Finale', exact: true });
  await finale.getByRole('link', { name: /Anna.*Ben/s }).waitFor();
  await anna.evaluate(() => { document.body.dataset.notReloaded = 'yes'; });

  const admin = await open('Admin', 'Admin-Test-123');
  await (await interactive(admin.getByRole('group', { name: 'Turnierbaum' }).getByRole('link', { name: /^Spiel 1 / }))).click();
  const panel = admin.getByRole('complementary', { name: /Details: Spiel 1/ });
  await panel.getByLabel('Anna', { exact: true }).fill('1');
  await panel.getByLabel('Dora', { exact: true }).fill('2');
  await panel.getByRole('button', { name: 'Ergebnis korrigieren' }).click();
  const dialog = admin.getByRole('dialog', { name: 'Ergebnis korrigieren' });
  await dialog.getByText('Dora kommt anstelle von Anna weiter.').waitFor();
  await dialog.getByRole('listitem').filter({ hasText: 'Spiel 3 · Finale' }).waitFor();
  await dialog.getByRole('button', { name: 'Korrigieren' }).click();
  await panel.getByText('1 : 2').waitFor();

  await finale.getByRole('link', { name: /Dora.*Ben/s }).waitFor();
  assert.equal(await anna.evaluate(() => document.body.dataset.notReloaded), 'yes');

  // Dropping out is on the participants tab: Ben leaves, and Dora wins the final without playing.
  const tabs = admin.getByRole('navigation', { name: 'Turnier', exact: true });
  await Promise.all([admin.waitForURL('**/participants'), tabs.getByRole('link', { name: 'Teilnehmer' }).click()]);
  const row = admin.getByRole('region', { name: 'Teilnehmer' }).getByRole('listitem').filter({ hasText: 'Ben Test' });
  await (await interactive(row.getByRole('button', { name: 'Aktionen: Ben' }))).click();
  await admin.getByRole('button', { name: 'Ausscheiden lassen' }).click();
  await admin.getByRole('dialog', { name: 'Ausscheiden lassen' }).getByRole('button', { name: 'Ausscheiden lassen' }).click();
  await row.getByText('Ausgeschieden', { exact: true }).waitFor();
  await finale.getByText('Kampflos').waitFor();

  await row.getByRole('button', { name: 'Aktionen: Ben' }).click();
  await admin.getByRole('button', { name: 'Ausscheiden zurücknehmen' }).click();
  const back = admin.getByRole('dialog', { name: 'Ausscheiden zurücknehmen' });
  await back.getByRole('listitem').filter({ hasText: 'Spiel 3 · Finale' }).waitFor();
  await back.getByRole('button', { name: 'Zurücknehmen' }).click();
  await finale.getByText('Kampflos').waitFor({ state: 'detached' });
});
