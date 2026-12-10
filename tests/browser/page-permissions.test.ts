import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive, openAdminArea, openSidebar } from '../fixtures/user-menu';
import { openRowMenu } from '../fixtures/row-menu';

test('Ein Admin beschränkt eine Seite im Editor auf eine Gruppe; nur deren Mitglied findet sie noch im Menü.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name, color) VALUES ('Orga', 'green');
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Mia', 'Mia', 'Beispiel', '${hash}'), ('Paul', 'Paul', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname IN ('Mia', 'Paul') AND g.name = 'Teilnehmer') OR (a.nickname = 'Mia' AND g.name = 'Orga');
    INSERT INTO pages (author_id, title, body, navigation_added_at) SELECT initial_admin_id, 'Turnierplan', 'Ab 18 Uhr.', CURRENT_TIMESTAMP FROM installation;
  `);
  const pageId = await installation.sql('SELECT id FROM pages');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  const signIn = async (nickname: string, password: string): Promise<Page> => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill(password);
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
    return page;
  };

  const admin = await signIn('Admin', 'Admin-Test-123');
  await openAdminArea(admin);
  await Promise.all([
    admin.waitForURL('**/admin/pages'),
    admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Seiten' }).press('Enter'),
  ]);
  await openRowMenu(admin, 'Turnierplan');
  await Promise.all([admin.waitForURL(`**/admin/pages/${pageId}/edit`), admin.getByRole('link', { name: 'Bearbeiten: Turnierplan' }).press('Enter')]);

  // Everyone is preselected; the restriction and its group are chosen by keyboard.
  const field = admin.getByRole('group', { name: 'Lesbar für' });
  assert.equal(await field.getByRole('radio', { name: 'Alle angemeldeten Konten' }).isChecked(), true);
  await field.getByRole('radio', { name: 'Alle angemeldeten Konten' }).focus();
  await admin.keyboard.press('ArrowDown');
  // Saving without a group says what is missing.
  await admin.getByRole('button', { name: 'Speichern' }).press('Enter');
  await admin.getByText('Wähle mindestens eine Gruppe, die die Seite lesen darf.').waitFor();
  await field.getByRole('checkbox', { name: 'Orga' }).press('Space');
  await admin.getByRole('button', { name: 'Speichern' }).press('Enter');
  await admin.getByText('Die Seite ist gespeichert.').waitFor();

  await admin.goto(`${origin}/admin/pages`);
  const row = admin.getByRole('row').filter({ hasText: 'Turnierplan' });
  await row.getByRole('list', { name: 'Lesbar nur für' }).getByText('Orga').waitFor();

  // Deleting the only group that reads a page says that its restriction goes with it.
  await Promise.all([
    admin.waitForURL('**/admin/permissions'),
    admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Rechte' }).press('Enter'),
  ]);
  await Promise.all([admin.waitForURL('**/admin/permissions/groups'), admin.getByRole('link', { name: 'Gruppen', exact: true }).press('Enter')]);
  await (await interactive(admin.getByRole('link', { name: /^Orga/ }))).press('Enter');
  await (await interactive(admin.getByRole('button', { name: 'Löschen: Orga' }))).press('Enter');
  const dialog = admin.getByRole('dialog', { name: 'Gruppe löschen' });
  await dialog.getByText('Nach dem Löschen sind sie nicht mehr beschränkt: „Turnierplan“.').waitFor();
  await dialog.getByRole('button', { name: 'Abbrechen' }).press('Enter');

  const menuEntry = (page: Page) => page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Turnierplan' });

  const paul = await signIn('Paul', 'Passwort-Test-1');
  await openSidebar(paul);
  await paul.getByRole('navigation', { name: 'Hauptnavigation' }).waitFor();
  assert.equal(await menuEntry(paul).count(), 0);
  const response = await paul.goto(`${origin}/pages/${pageId}`);
  assert.equal(response!.status(), 404);

  const mia = await signIn('Mia', 'Passwort-Test-1');
  await openSidebar(mia);
  await Promise.all([mia.waitForURL(`**/pages/${pageId}`), menuEntry(mia).press('Enter')]);
  await mia.getByRole('list', { name: 'Lesbar nur für' }).getByText('Orga').waitFor();
});
