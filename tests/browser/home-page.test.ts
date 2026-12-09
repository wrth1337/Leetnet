import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium, type Locator } from 'playwright';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSidebar } from '../fixtures/user-menu';

const box = async (locator: Locator) => {
  const bounds = await locator.boundingBox();
  assert.ok(bounds);
  return bounds;
};

test('Die Startseite zeigt Verwaltung, Ankündigungen, ungelesene Chats und wichtige Seiten, breit in zwei Spalten, schmal in einer.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const body = `Die Liste hängt an der **Theke**.\n\n- Margherita 8 €\n\nMehr in der [Küche](/pages/1). ${'Bitte rechnet passend ab. '.repeat(12)}`;
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Mia', 'Mia', 'Sommer', 'x');
    UPDATE accounts SET read_baseline_at = CURRENT_TIMESTAMP - INTERVAL '1 hour' WHERE nickname = 'Admin';
    INSERT INTO announcements (author_id, title, body, created_at)
      SELECT id, 'Getränke am Eingang', '${body}', CURRENT_TIMESTAMP - INTERVAL '5 minutes' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO announcements (author_id, title, body) SELECT id, 'Pizza bis 19 Uhr bestellen', '${body}' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO pages (author_id, title, body, navigation_added_at, position)
      SELECT id, 'Netzwerk und Strom', 'Steckdosen am Tisch.', CURRENT_TIMESTAMP, 1 FROM accounts WHERE nickname = 'Admin';
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
      SELECT a.id, r.id, gen_random_uuid(), 'Wer spielt mit?' FROM accounts a, chat_rooms r WHERE a.nickname = 'Mia' AND r.is_system;
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  const section = (name: string) => page.getByRole('main').getByRole('region', { name });
  const [admin, announcements, chats, pages] = ['Verwaltung', 'Ankündigungen', 'Ungelesene Chats', 'Wichtige Seiten'].map(section) as [Locator, Locator, Locator, Locator];
  const goHome = async () => {
    await page.goto(`${origin}/account`);
    if (page.viewportSize()!.width < 800) await openSidebar(page);
    await Promise.all([page.waitForURL(`${origin}/`), page.getByRole('link', { name: 'Startseite', exact: true }).click()]);
    await pages.waitFor();
  };

  for (const skin of ['catppuccin-mocha', 'cs16']) {
    await installation.sql(`UPDATE accounts SET skin = '${skin}' WHERE nickname = 'Admin'`);
    for (const width of [1280, 390]) {
      const where = `${skin} at ${width}px`;
      await page.setViewportSize({ width, height: 900 });
      await goHome();
      await page.evaluate(() => document.fonts.ready);
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/home-${skin}-${width}.png`, fullPage: true });

      assert.equal(await page.evaluate(() => document.documentElement.dataset.skin), skin);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${where} scrolls horizontally`);

      const [figures, left, upper, lower] = [await box(admin), await box(announcements), await box(chats), await box(pages)];
      assert.ok(figures.y + figures.height <= left.y, `${where}: the administration is not on top`);
      assert.ok(upper.y + upper.height <= lower.y, `${where}: chats are not above pages`);
      if (width >= 800) {
        assert.ok(Math.abs(left.y - upper.y) <= 1, `${where}: the columns start at ${left.y} and ${upper.y}`);
        assert.ok(upper.x > left.x + left.width, `${where}: chats are not the second column`);
      } else {
        assert.ok(left.y + left.height <= upper.y, `${where}: the sections are not stacked`);
        for (const name of ['Ankündigung verfassen', 'Alle Chats']) {
          assert.ok((await box(page.getByRole('link', { name }))).height >= 44, `${where}: "${name}" is too small to touch`);
        }
      }
    }
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await goHome();
  assert.equal(await page.getByRole('heading', { level: 1, name: 'LANtern' }).count(), 1);
  await page.getByText('Willkommen zurück, Admin.').waitFor();
  // Newest first, as plain text.
  assert.deepEqual(await announcements.getByRole('heading', { level: 3 }).allInnerTexts(), ['Pizza bis 19 Uhr bestellen', 'Getränke am Eingang']);
  for (const excerpt of await announcements.locator('.home-excerpt').allInnerTexts()) assert.doesNotMatch(excerpt, /\*\*|\]\(/);

  // The whole announcement opens it, the raised newest one like the rows below.
  for (const title of ['Pizza bis 19 Uhr bestellen', 'Getränke am Eingang']) {
    const entry = announcements.getByRole('listitem').filter({ hasText: title });
    const { width, height } = await box(entry);
    await Promise.all([page.waitForURL('**/announcements/*'), entry.click({ position: { x: width - 12, y: height - 12 } })]);
    await page.getByRole('heading', { level: 1, name: title }).waitFor();
    await goHome();
  }

  // By keyboard: a row of the announcements, a page and a figure lead where they say.
  await Promise.all([page.waitForURL('**/announcements/*'), announcements.getByRole('link', { name: 'Getränke am Eingang' }).press('Enter')]);
  await goHome();
  await Promise.all([page.waitForURL('**/pages/*'), pages.getByRole('link', { name: 'Netzwerk und Strom' }).press('Enter')]);
  await goHome();
  await Promise.all([page.waitForURL('**/admin/participants'), admin.getByRole('link', { name: /^Teilnehmer/ }).press('Enter')]);

  // The unread row opens its conversation; read, it is gone from the home page.
  await goHome();
  const unread = chats.getByRole('link', { name: /Wer spielt mit\?/ });
  await Promise.all([page.waitForURL('**/chat/rooms/*'), unread.press('Enter')]);
  await page.getByRole('main').getByText('Wer spielt mit?').last().waitFor();
  for (let attempt = 0; attempt < 50 && await installation.sql('SELECT count(*) FROM chat_read_states') === '0'; attempt += 1) {
    await page.waitForTimeout(100);
  }
  await goHome();
  await chats.getByText('Alles gelesen').waitFor();
});
