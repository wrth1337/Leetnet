import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Password').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Password').press('Enter')]);
}

test('Startseite, Ankündigung mit Kommentar und Seite erscheinen auf Englisch.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`
    INSERT INTO announcements (author_id, title, body)
    SELECT id, 'Pizza at seven', 'Order in the kitchen.' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO announcement_audience (announcement_id, group_id)
    SELECT n.id, g.id FROM announcements n, groups g WHERE g.default_name AND g.id <> (SELECT admin_group_id FROM installation);
    INSERT INTO pages (author_id, title, body, navigation_added_at)
    SELECT id, 'Getting here', 'Park behind the hall.', CURRENT_TIMESTAMP FROM accounts WHERE nickname = 'Admin';
    INSERT INTO page_readers (page_id, group_id)
    SELECT p.id, g.id FROM pages p, groups g WHERE g.default_name AND g.id <> (SELECT admin_group_id FROM installation)`);
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Admin', 'Admin-Test-123');

  // The home page: greeting, sections and the audience chip of the announcement, shown under the English default name.
  await page.goto(`${origin}/`);
  await page.getByText('Welcome back, Admin.').waitFor();
  await page.getByRole('heading', { name: 'Administration', level: 2 }).waitFor();
  await page.getByRole('heading', { name: 'Announcements', level: 2 }).waitFor();
  await page.getByRole('heading', { name: 'Important pages', level: 2 }).waitFor();
  await page.getByRole('link', { name: 'All announcements' }).waitFor();
  assert.match(await page.locator('.home-announcement').innerText(), /0 comments/);
  await page.locator('.home-announcement').getByLabel('Visible to').getByText('Participants').waitFor();

  // The announcement: comment form, publishing and deleting.
  await Promise.all([page.waitForURL('**/announcements/*'), page.getByRole('link', { name: 'Pizza at seven' }).press('Enter')]);
  await page.getByRole('heading', { name: 'Comments', level: 2 }).waitFor();
  await page.getByText('No comments yet.').waitFor();
  await page.getByText('Published on').waitFor();
  await page.getByLabel('Your comment').fill('I am in');
  await page.getByText('7 / 1000 characters').waitFor();
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await page.getByText('Your comment was published.').waitFor();
  await page.getByRole('heading', { name: 'Comments (1)' }).waitFor();
  await page.getByRole('button', { name: 'Delete comment by Admin' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete comment' });
  await dialog.getByText('Delete the comment by Admin for good? This can\'t be undone.').waitFor();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // The editor of the announcement: toolbar, preview and the formatting help.
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await page.getByRole('heading', { name: 'Edit announcement' }).waitFor();
  await page.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: 'Bold' }).waitFor();
  await page.getByText('Formatting help').click();
  await page.getByRole('columnheader', { name: 'You write' }).waitFor();
  await page.getByRole('radio', { name: 'Preview' }).or(page.getByRole('button', { name: 'Preview' })).first().click();
  await page.getByRole('region', { name: 'Preview' }).waitFor();

  // The page list through the home page, and the page with its readers.
  await page.goto(`${origin}/`);
  await Promise.all([page.waitForURL('**/pages/all'), page.getByRole('link', { name: 'All pages' }).press('Enter')]);
  await page.getByRole('heading', { name: 'All pages', level: 1 }).waitFor();
  await Promise.all([page.waitForURL('**/pages/*'), page.getByRole('link', { name: 'Getting here' }).first().press('Enter')]);
  await page.getByText('Last changed on').waitFor();
  await page.locator('.page-readers').getByLabel('Readable only by').getByText('Participants').waitFor();

  // The profile through the author of the announcement.
  await page.goto(`${origin}/`);
  await page.locator('.home-announcement').getByRole('link', { name: 'Admin' }).click();
  await page.getByRole('heading', { name: 'Profile', level: 1 }).waitFor();
  await page.getByText('No seat entered.').waitFor();
  await page.getByRole('link', { name: 'Go to “My account”' }).waitFor();
});
