import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openUserMenuEntry } from '../fixtures/user-menu';

test('Eine Ankündigung wird von der Startseite aus geöffnet und über die Werkzeugleiste zurückgenommen.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openUserMenuEntry(page, 'Verwaltung')]);
  await Promise.all([
    page.waitForURL('**/admin/announcements'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Ankündigungen' }).press('Enter'),
  ]);
  await Promise.all([page.waitForURL('**/admin/announcements/new'), page.getByRole('link', { name: 'Neue Ankündigung' }).press('Enter')]);
  await page.getByLabel('Titel').fill('Pizza bis 19 Uhr bestellen');
  await page.getByLabel('Text', { exact: true }).fill('Bestellung in der **Küche** abgeben.\nKarte: https://pizza.lan/karte.');
  await page.getByRole('button', { name: 'Speichern' }).press('Enter');
  await page.getByText('Die Ankündigung ist gespeichert.').waitFor();

  await page.goto(origin);
  const onHome = page.getByRole('region', { name: 'Ankündigungen' }).getByRole('link', { name: 'Pizza bis 19 Uhr bestellen' });
  await Promise.all([page.waitForURL('**/announcements/*'), onHome.press('Enter')]);
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), 'Pizza bis 19 Uhr bestellen');
  const article = page.getByRole('article');
  await article.getByText('Aktiv', { exact: true }).waitFor();
  assert.match(await article.innerText(), /Admin · Veröffentlicht am .+\d{2}:\d{2}/);
  assert.ok(await article.locator('time[datetime]').isVisible());
  const address = article.getByRole('link', { name: 'https://pizza.lan/karte' });
  assert.equal(await address.getAttribute('href'), 'https://pizza.lan/karte');
  // Clicking it leaves for that address; the request is answered here, the host does not exist.
  await page.context().route('https://pizza.lan/**', (route) => route.fulfill({ contentType: 'text/plain', body: 'Karte' }));
  const articleUrl = page.url();
  await Promise.all([page.waitForURL('https://pizza.lan/karte'), address.click()]);
  await page.goto(articleUrl);

  const toolbar = page.getByRole('group', { name: 'Werkzeugleiste' });
  assert.equal(await toolbar.getByRole('link', { name: 'Bearbeiten' }).count(), 1);
  const withdraw = toolbar.getByRole('button', { name: 'Von der Startseite nehmen' });
  await withdraw.focus();
  await page.getByRole('tooltip', { name: 'Von der Startseite nehmen' }).waitFor();
  await Promise.all([page.waitForURL('**/announcements/*?withdrawal=saved'), withdraw.press('Enter')]);
  await page.getByRole('status').filter({ hasText: 'Die Änderung wurde gespeichert.' }).waitFor();
  await article.getByText('Zurückgenommen', { exact: true }).waitFor();
  await toolbar.getByRole('button', { name: 'Wieder veröffentlichen' }).waitFor();
  if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true });

  await page.goto(origin);
  await page.getByRole('region', { name: 'Ankündigungen' }).getByText('Keine aktuellen Ankündigungen.').waitFor();
});
