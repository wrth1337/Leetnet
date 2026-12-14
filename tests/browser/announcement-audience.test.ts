import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSidebar } from '../fixtures/user-menu';

test('The kitchen creates an announcement only for "Orga"; only Orga sees it and is notified.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name, color) VALUES ('Küche', 'orange'), ('Orga', 'green');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'announcements.publish' FROM groups WHERE name = 'Küche';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Kim', 'Kim', 'Beispiel', '${hash}'), ('Mia', 'Mia', 'Beispiel', '${hash}'), ('Paul', 'Paul', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname <> 'Admin' AND g.name = 'Teilnehmer') OR (a.nickname = 'Kim' AND g.name = 'Küche')
       OR (a.nickname = 'Mia' AND g.name = 'Orga');
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  const signIn = async (nickname: string): Promise<Page> => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill('Passwort-Test-1');
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
    return page;
  };
  const toAnnouncements = async (page: Page) => {
    await openSidebar(page);
    await Promise.all([
      page.waitForURL('**/announcements'),
      page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Ankündigungen' }).press('Enter'),
    ]);
  };

  const kim = await signIn('Kim');
  await toAnnouncements(kim);
  await Promise.all([kim.waitForURL('**/announcements/new'), kim.getByRole('link', { name: 'Ankündigung verfassen' }).first().press('Enter')]);
  await kim.getByLabel('Titel').fill('Helferessen');
  await kim.getByRole('textbox', { name: 'Text' }).fill('Um 19 Uhr in der Küche.');
  // "Alle" is preselected; the restriction and its group are chosen by keyboard.
  const field = kim.getByRole('group', { name: 'Sichtbar für' });
  assert.equal(await field.getByRole('radio', { name: 'Alle' }).isChecked(), true);
  await field.getByRole('radio', { name: 'Alle' }).focus();
  await kim.keyboard.press('ArrowDown');
  await kim.getByRole('button', { name: 'Speichern' }).press('Enter');
  await kim.getByText('Wähle mindestens eine Gruppe, die die Ankündigung sehen soll.').waitFor();
  await field.getByRole('checkbox', { name: 'Orga' }).press('Space');
  await kim.getByRole('button', { name: 'Speichern' }).press('Enter');
  await kim.getByText('Die Ankündigung ist gespeichert.').waitFor();

  const paul = await signIn('Paul');
  await toAnnouncements(paul);
  await paul.getByText('Keine aktuellen Ankündigungen.').waitFor();
  await paul.goto(origin);
  await paul.getByRole('heading', { name: 'Ankündigungen' }).waitFor();
  assert.equal(await paul.getByText('Helferessen').count(), 0);
  await openSidebar(paul);
  await paul.getByRole('button', { name: /^Benachrichtigungen/ }).press('Enter');
  await paul.getByText('Alles gelesen').waitFor();

  const mia = await signIn('Mia');
  await openSidebar(mia);
  await mia.getByRole('button', { name: 'Benachrichtigungen, 1 neu' }).press('Enter');
  await mia.getByRole('link', { name: /Ankündigung: Helferessen/ }).waitFor();
  await mia.keyboard.press('Escape');
  await toAnnouncements(mia);
  const row = mia.getByRole('listitem').filter({ has: mia.getByRole('link', { name: 'Helferessen' }) });
  await row.getByRole('list', { name: 'Sichtbar für' }).getByText('Orga').waitFor();
});
