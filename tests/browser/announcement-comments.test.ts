import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive } from '../fixtures/user-menu';

test('An announcement is commented on from the home page; timestamp and comment count appear.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO announcements (author_id, title, body)
    SELECT initial_admin_id, 'Pizza bis 19 Uhr bestellen', 'In der Küche.' FROM installation`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  await page.goto(origin);
  const announcements = page.getByRole('region', { name: 'Ankündigungen' });
  await announcements.getByText('0 Kommentare').waitFor();
  await Promise.all([
    page.waitForURL('**/announcements/*'),
    announcements.getByRole('link', { name: 'Pizza bis 19 Uhr bestellen' }).press('Enter'),
  ]);
  const comments = page.getByRole('region', { name: /^Kommentare/ });
  await comments.getByText('Noch keine Kommentare.').waitFor();
  const submit = await interactive(comments.getByRole('button', { name: 'Kommentieren' }));

  // A text of only blanks is refused and stays in the field.
  const field = comments.getByLabel('Dein Kommentar');
  await field.fill('   ');
  await submit.press('Enter');
  await comments.getByRole('alert').filter({ hasText: '1 bis 1000 Zeichen' }).waitFor();
  assert.equal(await field.inputValue(), '   ');

  await field.fill('Zweimal Margherita: https://pizza.lan/karte');
  await field.press('Tab');
  assert.equal(await submit.evaluate((node) => node === document.activeElement), true);
  await page.keyboard.press('Enter');
  await comments.getByRole('status').filter({ hasText: 'Dein Kommentar wurde veröffentlicht.' }).waitFor();
  const comment = comments.getByRole('listitem');
  await comment.getByText('Zweimal Margherita').waitFor();
  assert.equal(await field.inputValue(), '');
  assert.equal(await comment.getByRole('link', { name: 'https://pizza.lan/karte' }).getAttribute('href'), 'https://pizza.lan/karte');
  assert.match(await comment.innerText(), /Admin\s*(gerade eben|vor 1 Min\.)/);
  const time = comment.locator('time');
  assert.match(await time.getAttribute('datetime') ?? '', /^\d{4}-\d{2}-\d{2}T/);
  assert.match(await time.getAttribute('title') ?? '', /\d{2}:\d{2}/);
  await comments.getByRole('heading', { name: 'Kommentare (1)' }).waitFor();
  if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true });

  // No horizontal scrolling on a narrow screen.
  await page.setViewportSize({ width: 390, height: 800 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto(origin);
  await announcements.getByText('1 Kommentar', { exact: false }).waitFor();

  // Deleting asks first.
  await page.goBack();
  // A reload is aborted while the restored page is still taking over its address.
  await page.waitForLoadState('networkidle');
  await page.reload();
  const remove = await interactive(comments.getByRole('button', { name: 'Kommentar von Admin löschen' }));
  await remove.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Kommentar löschen' });
  await dialog.getByRole('button', { name: 'Endgültig löschen' }).press('Enter');
  await dialog.getByRole('status').filter({ hasText: 'Der Kommentar wurde gelöscht.' }).waitFor();
  await dialog.getByRole('button', { name: 'Schließen' }).press('Enter');
  await comments.getByText('Noch keine Kommentare.').waitFor();
});
