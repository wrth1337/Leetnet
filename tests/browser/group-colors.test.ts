import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openAdminArea } from '../fixtures/user-menu';

test('An admin colours "Orga" by keyboard; participant list and profile show the colour.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Olga', 'Olga', 'Ordner', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, i.participant_group_id FROM accounts a CROSS JOIN installation i WHERE a.nickname = 'Olga'`);
  const olga = await installation.sql(`SELECT id FROM accounts WHERE nickname = 'Olga'`);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  const adminNavigation = page.getByRole('navigation', { name: 'Verwaltung' });
  await Promise.all([page.waitForURL('**/admin/permissions'), adminNavigation.getByRole('link', { name: 'Rechte' }).press('Enter')]);
  await Promise.all([
    page.waitForURL('**/admin/permissions/groups'),
    page.getByRole('navigation', { name: 'Rechte' }).getByRole('link', { name: 'Gruppen' }).press('Enter'),
  ]);

  // The dialog preselects "Neutral"; Tab leads from the name to the colours, the arrow keys choose one.
  await page.getByRole('button', { name: 'Gruppe anlegen' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Gruppe anlegen' });
  await dialog.waitFor();
  await page.keyboard.type('Orga');
  assert.equal(await dialog.getByRole('radio', { name: 'Neutral' }).isChecked(), true);
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  assert.equal(await dialog.getByRole('radio', { name: 'Rot' }).isChecked(), true);
  await page.keyboard.press('Enter');
  await dialog.getByText('Die Gruppe wurde angelegt').waitFor();
  await dialog.getByRole('button', { name: 'Gruppe öffnen' }).press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('heading', { level: 3, name: 'Orga' }).waitFor();
  const colorOfOrga = () => installation.sql(`SELECT color FROM groups WHERE name = 'Orga'`);
  assert.equal(await colorOfOrga(), 'red');

  // In the detail every choice is saved right away; three steps in a row end at the last one.
  await page.getByRole('radio', { name: 'Rot' }).focus();
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('ArrowRight');
  assert.equal(await page.getByRole('radio', { name: 'Grün' }).isChecked(), true);
  await page.getByText('Die Farbe von „Orga“ wurde gespeichert.').waitFor();
  const list = page.getByRole('list', { name: 'Gruppen', exact: true });
  await list.locator('.chip[data-color="green"]', { hasText: 'Orga' }).waitFor();
  assert.equal(await colorOfOrga(), 'green');

  await page.getByRole('button', { name: 'Mitglieder hinzufügen' }).press('Enter');
  const members = page.getByRole('dialog', { name: 'Mitglieder verwalten' });
  await members.waitFor();
  await members.getByLabel('Suche nach Name oder Nickname').fill('olga');
  await members.getByRole('button', { name: 'Hinzufügen: Olga' }).press('Enter');
  await members.getByText('Olga gehört jetzt zu „Orga“.').waitFor();
  await page.keyboard.press('Escape');
  await members.waitFor({ state: 'hidden' });

  await Promise.all([page.waitForURL('**/admin/participants'), adminNavigation.getByRole('link', { name: 'Teilnehmer' }).press('Enter')]);
  const row = page.getByRole('list', { name: 'Teilnehmerkonten' }).getByRole('link', { name: /@Olga/ });
  await row.locator('.chip[data-color="green"]', { hasText: 'Orga' }).waitFor();
  await row.press('Enter');
  const detail = page.getByRole('complementary', { name: 'Details: Olga Ordner' });
  await detail.locator('.chip[data-color="green"]', { hasText: 'Orga' }).waitFor();
  await Promise.all([page.waitForURL(`${origin}/people/${olga}`), detail.getByRole('link', { name: 'Profil ansehen' }).press('Enter')]);
  const chip = page.getByRole('main').getByRole('list', { name: 'Gruppen' }).getByRole('listitem').filter({ hasText: 'Orga' });
  assert.equal(await chip.getAttribute('data-color'), 'green');
  // The skin really paints the colour.
  const background = (locator: typeof chip) => locator.evaluate((element) => getComputedStyle(element).backgroundColor);
  const other = page.getByRole('main').getByRole('list', { name: 'Gruppen' }).getByRole('listitem').filter({ hasText: 'Teilnehmer' });
  assert.notEqual(await background(chip), await background(other));
});
