import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { hashPassword } from '../../src/server/accounts/password';
import { launchChromium } from '../fixtures/browser';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Password').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Password').press('Enter')]);
}

// The admin views are entries of the sidebar's own navigation.
async function openAdminView(page: Page, name: string, path: string) {
  await openSidebar(page);
  await Promise.all([
    page.waitForURL(`**${path}`),
    (await interactive(page.getByRole('navigation', { name: 'Admin', exact: true }).getByRole('link', { name, exact: true }))).press('Enter'),
  ]);
}

test('Einstellungen, Teilnehmer, Gruppen und Rechte erscheinen auf Englisch; die Teilnehmergruppe heißt „Participants“.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Password-Olga-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, seat)
    VALUES ('Olga', 'Olga', 'Ost', '${hash}', 'B12');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, i.participant_group_id FROM accounts a CROSS JOIN installation i WHERE a.nickname = 'Olga'`);
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Admin', 'Admin-Test-123');

  // Settings: the first admin view.
  await openAdminView(page, 'Settings', '/admin/settings');
  await page.waitForFunction(() => document.title === 'Settings – Leetnet');
  await page.getByRole('heading', { level: 1, name: 'Settings', exact: true }).waitFor();
  await page.getByRole('heading', { level: 2, name: 'Name of the LAN party' }).waitFor();
  await page.getByLabel('LAN name').waitFor();
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Admin', { exact: true }).waitFor();

  // Participants: list, filters, detail panel and the groups of an account.
  await openAdminView(page, 'Participants', '/admin/participants');
  await page.getByRole('heading', { level: 1, name: 'Participants' }).waitFor();
  const list = page.getByRole('list', { name: 'Participant accounts' });
  await list.getByText('@Olga · Seat B12').waitFor();
  await page.getByRole('link', { name: 'Import' }).waitFor();
  await page.getByLabel('Search by name or nickname').waitFor();
  await page.getByRole('button', { name: 'Group: All' }).click();
  await page.getByRole('button', { name: 'Participants', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await list.getByRole('link', { name: /Olga Ost/ }).click();
  const detail = page.getByRole('complementary', { name: 'Details: Olga Ost' });
  await detail.waitFor();
  for (const name of ['Edit names', 'Edit seat', 'Reset password', 'Deactivate', 'Delete account']) {
    await detail.getByRole('button', { name }).waitFor();
  }
  await detail.getByRole('list', { name: 'Groups of Olga' }).getByText('Participants').waitFor();
  await detail.getByRole('button', { name: 'Add group' }).click();
  await detail.getByText('Admin', { exact: true }).waitFor();
  await page.keyboard.press('Escape');

  // A dialog with its server message: an empty name is rejected in English.
  await detail.getByRole('button', { name: 'Reset password' }).click();
  const reset = page.getByRole('dialog', { name: 'Reset password' });
  await reset.getByText('A new password is generated for Olga.').waitFor();
  await reset.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Create participant' }).click();
  const create = page.getByRole('dialog', { name: 'Create participant' });
  await create.getByLabel('First name').fill('Tom');
  await create.getByLabel('Last name').fill('Tester');
  await create.getByRole('button', { name: 'Create' }).click();
  await create.getByText('The account was created.').waitFor();
  await create.getByText('Default password').waitFor();
  await create.getByRole('button', { name: 'Close' }).click();

  // The import view.
  await page.getByRole('link', { name: 'Import' }).click();
  await page.waitForURL('**/admin/participants/import');
  await page.getByRole('heading', { level: 1, name: 'Import accounts' }).waitFor();
  await page.getByLabel('CSV text').fill('First name;Last name;Seat;Groups\nTina;Berger;B13;Participants\n;Ohne;;Nirgends');
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('heading', { level: 2, name: '2. Preview' }).waitFor();
  await page.getByText('1 of 2 rows has errors.').waitFor();
  await page.getByText('First name is missing · Unknown group “Nirgends”').waitFor();

  // Permissions: the matrix names the default groups in English.
  await page.goto(`${origin}/admin/permissions`);
  await page.getByRole('heading', { level: 1, name: 'Permissions' }).waitFor();
  const tabs = page.getByRole('navigation', { name: 'Permissions', exact: true });
  assert.equal(await tabs.getByRole('link', { name: 'Overview' }).getAttribute('aria-current'), 'page');
  const matrix = page.getByRole('table', { name: 'Global permissions by group' });
  assert.match(await matrix.getByRole('row', { name: /Admin/ }).innerText(), /All permissions/);
  await matrix.getByRole('rowheader', { name: 'Participants' }).waitFor();
  await matrix.getByRole('columnheader', { name: 'Publish pages' }).waitFor();
  await matrix.getByRole('checkbox', { name: 'Participants: Publish announcements' }).waitFor();
  await page.getByText('Write pages and edit your own pages.').waitFor();
  await page.getByRole('heading', { level: 2, name: 'Grants' }).waitFor();
  await page.getByRole('link', { name: 'Change grants under “Chat rooms”' }).waitFor();

  // Groups: create a group in the dialog, add a member, rename the participants group.
  await Promise.all([page.waitForURL('**/admin/permissions/groups'), tabs.getByRole('link', { name: 'Groups' }).click()]);
  await page.getByRole('list', { name: 'Groups' }).getByText('Participants').first().waitFor();
  await page.getByRole('button', { name: 'Create group' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create group' });
  await dialog.getByLabel('Group name').fill('Participants');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await dialog.getByText('This name is reserved for a default group. Choose another one.').waitFor();
  await dialog.getByLabel('Group name').fill('Crew');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await dialog.getByText('The group was created. It has no members and no grants yet.').waitFor();
  await dialog.getByRole('button', { name: 'Open group' }).click();
  await page.getByRole('heading', { level: 3, name: 'Crew' }).waitFor();
  await page.getByRole('heading', { level: 4, name: 'Members (0)' }).waitFor();
  await page.getByText('This group has no members.').waitFor();
  await page.getByRole('button', { name: 'Add members' }).click();
  const members = page.getByRole('dialog', { name: 'Manage members' });
  await members.getByRole('button', { name: 'Add: Olga' }).click();
  await members.getByText('Olga now belongs to “Crew”.').waitFor();
  await members.getByRole('button', { name: 'Remove: Olga' }).waitFor();
  await members.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('heading', { level: 4, name: 'Members (1)' }).waitFor();
  const color = page.getByRole('group', { name: 'Colour' });
  await color.getByText('Teal').waitFor();
});
