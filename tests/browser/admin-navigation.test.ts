import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openAdminArea, openSidebar } from '../fixtures/user-menu';

const views = [
  { label: 'Einstellungen', path: '/admin/settings' },
  { label: 'Teilnehmer', path: '/admin/participants' },
  { label: 'Rechte', path: '/admin/permissions' },
  { label: 'Chaträume', path: '/admin/chat-rooms' },
  { label: 'Dateiablage', path: '/admin/files' },
  { label: 'Seiten', path: '/admin/pages' },
  { label: 'Ankündigungen', path: '/admin/announcements' },
  { label: 'Beamer-Ansicht', path: '/admin/screen' },
];

test('The administration switches between all views by keyboard and keeps the view after reloading.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);

  const navigation = page.getByRole('navigation', { name: 'Verwaltung' });
  assert.equal(await navigation.getByRole('link').count(), views.length);
  assert.equal(await navigation.locator('svg').count(), views.length);

  for (const [index, view] of views.entries()) {
    if (index > 0) {
      // From the previous link, one Tab reaches the next navigation entry; Enter opens it.
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => document.activeElement?.textContent?.trim());
      assert.equal(focused, view.label, `Tab does not reach ${view.label}`);
      assert.equal(await page.evaluate(() => document.activeElement?.matches(':focus-visible')), true, `No visible focus on ${view.label}`);
      await Promise.all([page.waitForURL(`**${view.path}`), page.keyboard.press('Enter')]);
    }
    assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), view.label);
    assert.equal(await navigation.getByRole('link', { name: view.label }).getAttribute('aria-current'), 'page');
    assert.equal(await navigation.locator('[aria-current="page"]').count(), 1);
    // After loading a view the focus restarts at the top; return to the current entry for the next Tab.
    await navigation.getByRole('link', { name: view.label }).focus();
  }

  // Reload keeps the last view and its marker.
  await page.reload();
  assert.ok(page.url().endsWith('/admin/screen'));
  assert.equal(await navigation.getByRole('link', { name: 'Beamer-Ansicht' }).getAttribute('aria-current'), 'page');

  // /admin leads to the settings.
  await page.goto(`${origin}/admin`);
  assert.ok(page.url().endsWith('/admin/settings'));

  // Narrow screens: the views sit behind the menu button, the content below the bar, and the page does not scroll sideways.
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${origin}/admin/participants`);
  assert.equal(await navigation.count(), 0);
  const barBox = await page.locator('.app-sidebar').boundingBox();
  const mainBox = await page.locator('main').boundingBox();
  assert.ok(barBox && mainBox && barBox.y + barBox.height <= mainBox.y + 1, 'The header overlaps the content.');
  await openSidebar(page);
  assert.equal(await navigation.getByRole('link').count(), views.length);
  assert.equal(await navigation.getByRole('link', { name: 'Teilnehmer' }).getAttribute('aria-current'), 'page');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, `The page scrolls horizontally (${overflow} px)`);
});
