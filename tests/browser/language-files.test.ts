import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { hashPassword } from '../../src/server/accounts/password';
import { launchChromium } from '../fixtures/browser';
import { interactive } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Password').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Password').press('Enter')]);
}

const picture = Buffer.concat([
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'),
  Buffer.from('button'),
]);

test('File storage, upload, dialogs and server messages appear in English.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Password-Olga-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Olga', 'Olga', 'Ost', '${hash}');
    INSERT INTO groups (name) VALUES ('Crew');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Olga' AND g.name = 'Crew';
    INSERT INTO file_categories (name) VALUES ('Patches');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, g.id, 'upload' FROM file_categories c, groups g WHERE g.name = 'Crew'`);
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Olga', 'Password-Olga-1');

  // Through the navigation to the file area.
  await Promise.all([
    page.waitForURL('**/files'),
    page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Files', exact: true }).click(),
  ]);
  assert.equal(await page.title(), 'Files – Leetnet');
  await page.getByRole('heading', { level: 1, name: 'Files', exact: true }).waitFor();
  await page.getByRole('region', { name: 'Categories' }).waitFor();
  const list = page.getByRole('region', { name: 'File list' });
  await list.getByText('No files yet. Drag files here or choose “Upload”.').waitFor();
  await page.getByLabel('Search files').waitFor();

  // Upload with the panel.
  const chooser = page.waitForEvent('filechooser');
  await (await interactive(list.getByRole('button', { name: 'Upload' }).first())).press('Enter');
  await (await chooser).setFiles({ name: 'button.png', mimeType: 'image/png', buffer: picture });
  const panel = page.getByRole('region', { name: 'Uploads' });
  await panel.getByText('Uploads (1 of 1 done)').waitFor();
  await panel.getByText('Done', { exact: true }).waitFor();
  assert.match(await panel.innerText(), /to “Patches”/);
  await list.getByRole('rowheader', { name: 'button.png' }).waitFor();
  await list.getByText(/^1 file · /).waitFor();
  for (const name of ['Name', 'Size', 'Uploaded by', 'Uploaded on']) await list.getByRole('columnheader', { name }).waitFor();

  // The row menu and the rename dialog with the server's answer.
  await (await interactive(list.getByRole('button', { name: 'Actions: button.png' }))).press('Enter');
  await list.getByRole('link', { name: 'Download: button.png', exact: true }).waitFor();
  for (const name of ['Copy link', 'Share in chat', 'Rename', 'Delete']) {
    await page.getByRole('button', { name, exact: true }).waitFor();
  }
  await page.getByRole('button', { name: 'Rename', exact: true }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Rename file' });
  await dialog.getByLabel('New name').fill('a/b.png');
  await dialog.getByRole('button', { name: 'Save' }).press('Enter');
  await dialog.getByText('Enter a file name of 1 to 255 characters without “/” and “\\”.').waitFor();
  await dialog.getByRole('button', { name: 'Cancel' }).press('Enter');

  // Search.
  await page.getByLabel('Search files').fill('zzz');
  await page.getByRole('heading', { level: 2, name: 'Search results for “zzz”' }).waitFor();
  await page.getByText('No files found for “zzz”.').waitFor();
  await page.getByLabel('Search files').press('Escape');

  // The permanent address of a file that does not exist.
  await page.goto(`${origin}/files/999999`);
  await page.getByRole('heading', { name: 'File not available' }).waitFor();
});
