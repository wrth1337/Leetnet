import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { version } from '../../package.json';

// Checks a status page and takes its way back to the start page.
async function expectStatusPage(page: Page, origin: string, heading: string, message: RegExp, title: string) {
  await page.getByRole('heading', { level: 1, name: heading }).waitFor();
  assert.match(await page.locator('main .notice').innerText(), message);
  await page.waitForFunction((expected) => document.title === expected, title);
  assert.equal((await page.locator('footer').innerText()).trim(), `Leetnet ${version}`);
  const back = page.getByRole('link', { name: 'Zur Startseite', exact: true });
  await back.focus();
  await Promise.all([page.waitForURL(`${origin}/`), page.keyboard.press('Enter')]);
}

test('Unknown address, missing access and server error show their own pages with a way back and a browser title.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Gast-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Gast', 'Gisela', 'Gast', '${hash}')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Gast');
  await page.getByLabel('Passwort').fill('Passwort-Gast-1');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await page.waitForFunction(() => document.title === 'Mein Konto – Leetnet');

  // Neither address has an entry in the interface of a participant, so they are opened directly.
  const unknown = await page.goto(`${origin}/gibt-es-nicht`);
  assert.equal(unknown?.status(), 404);
  await expectStatusPage(page, origin, 'Seite nicht gefunden', /gibt es nichts/, 'Nicht gefunden – Leetnet');
  await page.waitForFunction(() => document.title === 'Leetnet');

  const forbidden = await page.goto(`${origin}/admin/participants`);
  assert.equal(forbidden?.status(), 403);
  assert.equal(await page.getByRole('navigation', { name: 'Verwaltung' }).count(), 0);
  assert.equal(await page.getByRole('alert').filter({ hasText: 'keinen Zugriff' }).count(), 1);
  await expectStatusPage(page, origin, 'Kein Zugriff', /keinen Zugriff/, 'Kein Zugriff – Leetnet');

  // A server error: the page behind a menu entry cannot be read for a moment.
  await installation.sql(`INSERT INTO pages (title, body, author_id, navigation_added_at, position)
    VALUES ('Infos', 'Willkommen.', (SELECT id FROM accounts WHERE nickname = 'Gast'), now(), 1)`);
  await page.goto(origin);
  const entry = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Infos' });
  await entry.waitFor();
  await installation.sql('ALTER TABLE pages RENAME TO pages_away');
  await entry.press('Enter');
  await page.getByRole('heading', { level: 1, name: 'Serverfehler' }).waitFor();
  await page.getByRole('button', { name: 'Erneut versuchen' }).waitFor();
  await installation.sql('ALTER TABLE pages_away RENAME TO pages');
  await expectStatusPage(page, origin, 'Serverfehler', /schiefgegangen/, 'Serverfehler – Leetnet');
  await page.getByRole('heading', { level: 1, name: 'Serverfehler' }).waitFor({ state: 'detached' });

  // "Try again" loads the same address once the cause is gone.
  await installation.sql('ALTER TABLE pages RENAME TO pages_away');
  await page.goto(`${origin}/pages/${await installation.sql("SELECT id FROM pages_away WHERE title = 'Infos'")}`);
  const retry = page.getByRole('button', { name: 'Erneut versuchen' });
  await retry.waitFor();
  await installation.sql('ALTER TABLE pages_away RENAME TO pages');
  await page.waitForLoadState('networkidle'); // the button needs its client code
  await retry.press('Enter');
  await page.getByRole('heading', { level: 1, name: 'Infos' }).waitFor();
  await page.waitForFunction(() => document.title === 'Infos – Leetnet');
});
