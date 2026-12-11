import { test } from 'node:test';
import type { Page } from 'playwright';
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

test('Chaträume, Dateiablage, Seiten und Ankündigungen der Verwaltung erscheinen auf Englisch.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`
    INSERT INTO file_categories (name) VALUES ('Patches');
    INSERT INTO groups (name) VALUES ('Crew')`);
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Admin', 'Admin-Test-123');

  // Chat rooms: the system room under its English name, and its fixed state.
  await openAdminView(page, 'Chat rooms', '/admin/chat-rooms');
  await page.waitForFunction(() => document.title === 'Chat rooms – LANtern');
  const rooms = page.getByRole('list', { name: 'Chat rooms' });
  await rooms.getByText('All accounts read and write').waitFor();
  await rooms.getByText('System room').waitFor();
  await rooms.getByRole('link', { name: /General/ }).click();
  await page.getByText("System room, can't be changed").waitFor();
  await page.getByRole('button', { name: 'Create room' }).click();
  const createRoom = page.getByRole('dialog', { name: 'Create room' });
  await createRoom.getByLabel('Room name').fill('general');
  await createRoom.getByRole('button', { name: 'Create' }).click();
  await createRoom.getByText('This name is reserved for the system room.').waitFor();
  await createRoom.getByLabel('Room name').fill('Orga');
  await createRoom.getByRole('button', { name: 'Create' }).click();
  await createRoom.getByText('The room was created. Until you grant access, only admins can see it.').waitFor();
  await createRoom.getByRole('button', { name: 'Close' }).click();

  // File storage: categories, grants dialog, then the tabs.
  await openAdminView(page, 'File storage', '/admin/files');
  await page.getByRole('heading', { level: 1, name: 'File storage', exact: true }).waitFor();
  await page.getByText(/used · .* free/).waitFor();
  await page.getByText('Admins have every permission in every category.').waitFor();
  const categories = page.getByRole('list', { name: 'Categories of the file storage' });
  await categories.getByRole('link', { name: /Patches/ }).click();
  const detail = page.getByRole('complementary', { name: 'Details: Patches' });
  for (const name of ['Move up', 'Move down', 'Change grants', 'Rename', 'Delete category']) {
    await detail.getByRole('button', { name }).waitFor();
  }
  await detail.getByRole('button', { name: 'Change grants' }).click();
  const grants = page.getByRole('dialog', { name: 'Grants' });
  await grants.getByText('Who may download from or upload to “Patches”?', { exact: false }).waitFor();
  await grants.getByRole('combobox', { name: 'Crew' }).click();
  await grants.getByRole('option', { name: 'Download', exact: true }).click();
  await grants.getByText('The grant for “Crew” was saved.').waitFor();
  await grants.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('link', { name: 'Open uploads' }).click();
  await page.waitForURL('**/admin/files/uploads');
  await page.getByText('No open uploads.').waitFor();
  await page.getByRole('link', { name: 'Downloads' }).click();
  await page.waitForURL('**/admin/files/downloads');
  await page.getByRole('heading', { level: 2, name: 'Running downloads' }).waitFor();
  await page.getByText('No running downloads.').waitFor();
  await page.getByLabel('Total bandwidth in MB/s').waitFor();

  // Pages and announcements.
  await openAdminView(page, 'Pages', '/admin/pages');
  await page.getByText('There are no pages yet.').waitFor();
  await page.getByRole('link', { name: 'New page' }).waitFor();
  await openAdminView(page, 'Announcements', '/admin/announcements');
  await page.getByRole('heading', { level: 2, name: 'Active announcements' }).waitFor();
  await page.getByText('There is no withdrawn announcement.').waitFor();
  await page.getByRole('link', { name: 'New announcement' }).waitFor();
});
