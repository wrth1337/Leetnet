import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

test('Eine lange Dateiliste zeigt zuerst 100 Zeilen, ergänzt sie auf Knopfdruck und beginnt beim Sortieren neu.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Dateien-1');
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Olga', 'Olga', 'Ost', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Olga' AND g.name = 'Orga';
    INSERT INTO file_categories (name) VALUES ('Material');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, g.id, 'download' FROM file_categories c, groups g WHERE g.name = 'Orga';
    INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id, uploaded_at)
      SELECT c.id, 'datei-' || lpad(n::text, 3, '0') || '.zip', gen_random_uuid(), 1024, 'application/zip',
             sha256(n::text::bytea), a.id, CURRENT_TIMESTAMP - interval '2 days' + n * interval '1 minute'
      FROM file_categories c, accounts a, generate_series(1, 130) n WHERE a.nickname = 'Olga';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Olga', 'Passwort-Dateien-1');
  const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await Promise.all([page.waitForURL(`${origin}/files`), navigation.getByRole('link', { name: 'Dateien', exact: true }).click()]);

  const list = page.getByRole('region', { name: 'Dateiliste' });
  const rows = list.getByRole('rowheader');
  await rows.first().waitFor();
  // Newest first: the last file came last.
  assert.equal(await rows.count(), 100);
  assert.equal(await rows.first().innerText(), 'datei-130.zip');
  // The heading still counts every file.
  await list.getByText('130 Dateien').waitFor();

  const more = list.getByRole('button', { name: '30 weitere anzeigen (30 ausgeblendet)' });
  await more.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.files-table tbody tr').length === 130);
  assert.equal(await list.getByRole('button', { name: /weitere anzeigen/ }).count(), 0);

  // Sorting starts over with the first 100 rows of the new order.
  await list.getByRole('button', { name: 'Name' }).press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.files-table tbody tr').length === 100);
  assert.equal(await rows.first().innerText(), 'datei-001.zip');
  await list.getByRole('button', { name: '30 weitere anzeigen (30 ausgeblendet)' }).waitFor();

  // When the new order cannot be loaded, the mark of the old one adds nothing.
  const sortedBySize = (url: URL) => url.pathname === '/files/list' && url.searchParams.get('sort') === 'size';
  await page.route(sortedBySize, (route) => route.abort());
  await list.getByRole('button', { name: 'Größe' }).press('Enter');
  await list.getByText('Die Dateien konnten nicht geladen werden.').waitFor();
  assert.ok(await list.getByRole('button', { name: /weitere anzeigen/ }).isDisabled());
  await page.unroute(sortedBySize);
  await list.getByRole('button', { name: 'Erneut versuchen' }).press('Enter');
  await list.getByText('Die Dateien konnten nicht geladen werden.').waitFor({ state: 'detached' });
  assert.equal(await rows.count(), 100);
  await list.getByRole('button', { name: '30 weitere anzeigen (30 ausgeblendet)' }).press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.files-table tbody tr').length === 130);
  await list.getByRole('button', { name: 'Name' }).press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.files-table tbody tr').length === 100);

  // The menu of a row is built when it opens, and the keyboard reaches its items.
  const menu = list.getByRole('row').nth(1).getByRole('button', { name: /datei-001\.zip/ });
  await menu.press('ArrowDown');
  await page.getByRole('link', { name: 'Herunterladen' }).first().waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Herunterladen');
  await page.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
});
