import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Spiele-1';

async function signIn(page: Page, origin: string, nickname: string, secret: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(secret);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

const follow = async (page: Page, name: string, url: string) => {
  await openSidebar(page);
  const link = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name, exact: true });
  await Promise.all([page.waitForURL(url), (await interactive(link)).click()]);
};

test('From the programme and from "Your game" you get into the tournament; a new round time appears without reloading.', async (t) => {
  const { installation, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Test', '${hash}'), ('Ben', 'Ben', 'Test', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
    INSERT INTO tournaments (title, format, max_participants, location, starts_at, registration_closes_at, drawn_entries, started_at, created_by)
      SELECT 'Kicker', 'knockout', 4, 'Foyer', now(), now() - interval '1 minute', 2, now(), id FROM accounts WHERE nickname = 'Admin';
    INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed)
      SELECT t.id, 'solo', a.id, array_position(ARRAY['Anna', 'Ben'], a.nickname)
      FROM tournaments t, accounts a WHERE a.nickname <> 'Admin';
    INSERT INTO tournament_matches (tournament_id, round, position, home_entry_id, away_entry_id)
      SELECT t.id, 1, 0, (SELECT id FROM tournament_entries WHERE seed = 1), (SELECT id FROM tournament_entries WHERE seed = 2)
      FROM tournaments t;
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, created_by)
      SELECT 'Schach', 'knockout', 4, now() + interval '2 days', now() + interval '2 days', id FROM accounts WHERE nickname = 'Admin';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  await signIn(page, origin, 'Anna', password);

  // From the programme into the tournament.
  await follow(page, 'Programm', '**/schedule');
  await Promise.all([page.waitForURL(/\/tournaments\/\d+/), page.getByRole('link', { name: 'Kicker', exact: true }).click()]);

  // A round time that the leader sets appears in the open programme.
  await follow(page, 'Programm', '**/schedule');
  await page.getByRole('link', { name: 'Schach', exact: true }).first().waitFor();
  // A mark that a reload would remove.
  await page.evaluate(() => { document.body.dataset.notReloaded = 'yes'; });
  const Cookie = (await login('Admin', 'Admin-Test-123')).headers.getSetCookie()[0]!.split(';')[0]!;
  const body = new FormData();
  body.set('intent', 'round-times');
  body.set('version', '1');
  body.set('final', toBerlinLocalInput(new Date(Date.now() + 72 * 3_600_000)));
  const schach = await installation.sql(`SELECT id FROM tournaments WHERE title = 'Schach'`);
  const saved = await request(`/tournaments/${schach}/actions`, { method: 'POST', headers: { Cookie, Origin: origin }, body });
  assert.equal(saved.status, 200);
  await page.getByRole('list', { name: 'Turniere' }).getByRole('listitem').filter({ hasText: /Schach.*Finale/ }).waitFor();
  assert.equal(await page.evaluate(() => document.body.dataset.notReloaded), 'yes');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scrolling');

  // From "Your games" on the home page to the own match, with the keyboard.
  await follow(page, 'Startseite', `${origin}/`);
  const games = page.getByRole('region', { name: 'Dein Spiel' });
  await games.getByText(/gegen Ben$/).waitFor();
  await Promise.all([
    page.waitForURL(/\/bracket\?match=\d+$/),
    (await interactive(games.getByRole('link', { name: 'Ergebnis melden' }))).press('Enter'),
  ]);
  await page.getByRole('complementary', { name: /Details: Spiel 1:/ }).waitFor();

  // The profile lists the tournament and leads there.
  const anna = await installation.sql(`SELECT id FROM accounts WHERE nickname = 'Anna'`);
  await Promise.all([page.waitForURL(`**/people/${anna}`), page.getByRole('complementary').getByRole('link', { name: 'Anna' }).first().click()]);
  await Promise.all([
    page.waitForURL(/\/tournaments\/\d+$/),
    page.getByRole('region', { name: 'Turniere' }).getByRole('link', { name: 'Kicker' }).click(),
  ]);
});
