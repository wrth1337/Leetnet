import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { openSession } from '../fixtures/session';
import { interactive, openAdminArea } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

test('The time zone chosen in the settings applies to the programme, whatever the device says.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO schedule_items (title, starts_at, author_id)
    SELECT 'Pizza', '2030-12-11T17:30:00Z', id FROM accounts WHERE nickname = 'Admin'`);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: 'America/Lima' })).newPage();
  await openSession(page, origin, 'Admin', 'Admin-Test-123');

  const openProgramme = async () => {
    const link = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Programm', exact: true });
    await Promise.all([page.waitForURL('**/schedule'), (await interactive(link)).click()]);
  };
  await openProgramme();
  await page.getByText('18:30').first().waitFor();

  await openAdminArea(page);
  const select = await interactive(page.getByRole('combobox', { name: 'Zeitzone der Party' }));
  assert.match(await select.innerText(), /Europe\/Berlin/);
  // By keyboard: open, type the beginning of the name, choose.
  await select.press('Enter');
  await page.keyboard.type('Asia/Tokyo');
  await page.keyboard.press('Enter');
  assert.match(await select.innerText(), /Asia\/Tokyo/);
  await page.locator('#time-zone').getByRole('button', { name: 'Speichern', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Die Zeitzone wurde gespeichert.' }).waitFor();

  await openProgramme();
  await page.getByText('02:30').first().waitFor();
  assert.equal(await page.getByText('18:30').count(), 0);
});
