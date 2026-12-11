import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Redaktion und Küche erreichen Verfassen, ältere Seiten und zurückgenommene Ankündigungen von der Startseite aus.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion'), ('Küche');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'pages.publish' FROM groups WHERE name = 'Redaktion';
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'announcements.publish' FROM groups WHERE name = 'Küche';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Martina', 'Martina', 'Beispiel', '${hash}'), ('Koch', 'Kai', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname = 'Martina' AND g.name = 'Redaktion') OR (a.nickname = 'Koch' AND g.name = 'Küche');
    INSERT INTO pages (author_id, title, body, created_at)
    SELECT id, 'Alte Anreise', 'Parken hinter der Halle.', CURRENT_TIMESTAMP - INTERVAL '30 days' FROM accounts WHERE nickname = 'Martina';
    INSERT INTO pages (author_id, title, body)
    SELECT a.id, 'Neuigkeit ' || n, 'Text' FROM accounts a CROSS JOIN generate_series(1, 10) AS n WHERE a.nickname = 'Admin';
    INSERT INTO announcements (author_id, title, body, withdrawn_at)
    SELECT id, 'Pizza bis 19 Uhr bestellen', 'In der Küche.', CURRENT_TIMESTAMP FROM accounts WHERE nickname = 'Koch';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const signIn = async (nickname: string) => {
    const page = await browser.newPage();
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill('Passwort-Test-1');
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
    return page;
  };
  const goHome = (page: Page) => Promise.all([
    page.waitForURL(`${origin}/`), page.getByRole('link', { name: /zur Startseite/ }).press('Enter'),
  ]);
  const screenshot = async (page: Page, name: string) => {
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/${name}.png`, fullPage: true });
  };

  // Editor: writes a page through the button, then finds an older one that the home page does not show.
  const editor = await signIn('Martina');
  await goHome(editor);
  await screenshot(editor, 'home-editor');
  const pagesSection = editor.getByRole('region', { name: 'Wichtige Seiten' });
  assert.equal(await pagesSection.getByRole('link', { name: 'Alte Anreise' }).count(), 0);
  await Promise.all([editor.waitForURL('**/pages/new'), pagesSection.getByRole('link', { name: 'Seite verfassen' }).press('Enter')]);
  await editor.getByLabel('Titel').fill('Netzwerk und Strom');
  await editor.getByLabel('Text', { exact: true }).fill('Steckdosen am Tisch.');
  await editor.getByRole('button', { name: 'Speichern' }).press('Enter');
  await editor.getByText('Die Seite ist gespeichert.').waitFor();

  await goHome(editor);
  await Promise.all([editor.waitForURL('**/pages/all'), pagesSection.getByRole('link', { name: 'Alle Seiten' }).press('Enter')]);
  const entries = editor.getByRole('main').getByRole('listitem');
  assert.equal(await entries.count(), 12);
  for (const title of ['Alte Anreise', 'Netzwerk und Strom']) {
    assert.equal(await entries.filter({ hasText: title }).getByText('Eigene Seite').count(), 1);
  }
  assert.equal(await entries.filter({ hasText: 'Eigene Seite' }).count(), 2);
  await screenshot(editor, 'all-pages');
  await Promise.all([editor.waitForURL('**/pages/*'), editor.getByRole('link', { name: 'Alte Anreise' }).press('Enter')]);
  await editor.getByRole('heading', { name: 'Alte Anreise', level: 1 }).waitFor();

  // Kitchen: finds the withdrawn announcement from the home page and publishes it again.
  const cook = await signIn('Koch');
  await goHome(cook);
  const announcements = cook.getByRole('region', { name: 'Ankündigungen' });
  await announcements.getByText('Keine aktuellen Ankündigungen.').waitFor();
  assert.equal(await cook.getByRole('link', { name: 'Seite verfassen' }).count(), 0);
  await Promise.all([
    cook.waitForURL('**/announcements/withdrawn'),
    announcements.getByRole('link', { name: 'Zurückgenommene' }).press('Enter'),
  ]);
  await screenshot(cook, 'withdrawn');
  await Promise.all([
    cook.waitForURL('**/announcements/*'),
    cook.getByRole('main').getByRole('link', { name: 'Pizza bis 19 Uhr bestellen' }).press('Enter'),
  ]);
  const restore = cook.getByRole('button', { name: 'Wieder veröffentlichen' });
  await Promise.all([cook.waitForURL('**/announcements/*?withdrawal=saved'), restore.press('Enter')]);
  await cook.getByRole('article').getByText('Aktiv', { exact: true }).waitFor();
  await goHome(cook);
  await announcements.getByRole('link', { name: 'Pizza bis 19 Uhr bestellen' }).waitFor();
});
