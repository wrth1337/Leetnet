import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Alle Ankündigungen sind über die Seitenleiste und die Startseite erreichbar, ältere lädt „Weitere laden“ nach.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO announcements (author_id, title, body, created_at)
    SELECT a.id, 'Meldung ' || n, 'Bitte alle lesen.', CURRENT_TIMESTAMP - (30 - n) * INTERVAL '1 minute'
    FROM accounts a, generate_series(1, 25) AS n WHERE a.nickname = 'Admin'`);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  const main = page.getByRole('main');
  const entry = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Ankündigungen', exact: true });
  const titles = () => main.getByRole('heading', { level: 2 }).allInnerTexts();
  const newest = (count: number) => Array.from({ length: count }, (_, index) => `Meldung ${25 - index}`);
  const more = main.getByRole('button', { name: 'Weitere laden' });

  await Promise.all([page.waitForURL(`${origin}/announcements`), entry.click()]);
  await main.getByRole('heading', { level: 1, name: 'Ankündigungen' }).waitFor();
  assert.equal(await entry.getAttribute('aria-current'), 'page');
  assert.deepEqual(await titles(), newest(20));
  await main.getByRole('link', { name: 'Ankündigung verfassen' }).waitFor();
  await main.getByRole('link', { name: 'Zurückgenommene' }).waitFor();

  // A failed attempt says so and keeps the button for another one.
  await page.route('**/announcements/list**', (route) => route.abort());
  await more.press('Enter');
  await main.getByText('Der Server ist nicht erreichbar.').waitFor();
  assert.equal((await titles()).length, 20);
  await page.unroute('**/announcements/list**');

  // By keyboard. The focus moves to the first of the added ones, because the button is gone.
  await more.press('Enter');
  await main.getByRole('heading', { level: 2, name: 'Meldung 1', exact: true }).waitFor();
  assert.deepEqual(await titles(), newest(25));
  assert.equal(await more.count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Meldung 5');

  await Promise.all([page.waitForURL('**/announcements/*'), page.keyboard.press('Enter')]);
  await main.getByRole('heading', { level: 1, name: 'Meldung 5' }).waitFor();

  // From the home page, also on a narrow screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await openSidebar(page);
  await Promise.all([page.waitForURL(`${origin}/`), page.getByRole('link', { name: 'Startseite', exact: true }).click()]);
  await Promise.all([page.waitForURL(`${origin}/announcements`), main.getByRole('link', { name: 'Alle Ankündigungen' }).click()]);
  await more.click();
  await main.getByRole('heading', { level: 2, name: 'Meldung 1', exact: true }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'The page scrolls horizontally.');
});
