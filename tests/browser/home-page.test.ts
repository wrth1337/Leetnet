import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSidebar } from '../fixtures/user-menu';

const box = async (locator: Locator) => {
  const bounds = await locator.boundingBox();
  assert.ok(bounds);
  return bounds;
};

test('The home page shows administration, announcements, unread chats and important pages, in two columns when wide, one when narrow.', async (t) => {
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
    INSERT INTO schedule_items (title, starts_at, ends_at, location, author_id)
      SELECT 'Mario-Kart-Turnier', CURRENT_TIMESTAMP - INTERVAL '10 minutes', CURRENT_TIMESTAMP + INTERVAL '1 hour', 'Halle', id
      FROM accounts WHERE nickname = 'Admin';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  const section = (name: string) => page.getByRole('main').getByRole('region', { name });
  const [admin, announcements, schedule, chats, pages] = ['Verwaltung', 'Ankündigungen', 'Programm heute', 'Ungelesene Chats', 'Wichtige Seiten']
    .map(section) as [Locator, Locator, Locator, Locator, Locator];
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

      const [figures, left, first, upper, lower] = [
        await box(admin), await box(announcements), await box(schedule), await box(chats), await box(pages),
      ];
      assert.ok(figures.y + figures.height <= left.y, `${where}: the administration is not on top`);
      assert.ok(first.y + first.height <= upper.y, `${where}: the programme is not above the chats`);
      assert.ok(upper.y + upper.height <= lower.y, `${where}: chats are not above pages`);
      // The actions stand in one line with their heading, also in the narrow column.
      const [heading, action] = [
        await box(announcements.getByRole('heading', { level: 2 })), await box(announcements.getByRole('link', { name: 'Ankündigung verfassen' })),
      ];
      assert.ok(action.y < heading.y + heading.height, `${where}: the actions of the announcements wrap below the heading`);
      if (width >= 800) {
        assert.ok(Math.abs(left.y - first.y) <= 1, `${where}: the columns start at ${left.y} and ${first.y}`);
        assert.ok(first.x > left.x + left.width, `${where}: the programme is not in the second column`);
      } else {
        assert.ok(left.y + left.height <= first.y, `${where}: the sections are not stacked`);
        for (const name of ['Ankündigung verfassen', 'Ganzes Programm', 'Alle Chats']) {
          assert.ok((await box(page.getByRole('link', { name }))).height >= 44, `${where}: "${name}" is too small to touch`);
        }
      }
    }
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await goHome();
  assert.equal(await page.getByRole('heading', { level: 1, name: 'Willkommen zurück, Admin' }).count(), 1);
  // What is running is a card of its own above the columns and leads to the programme.
  const current = page.getByRole('main').getByRole('link', { name: /Jetzt.*Mario-Kart-Turnier.*Halle/ });
  await Promise.all([page.waitForURL('**/schedule'), current.press('Enter')]);
  await goHome();
  // The dot marks what the bell counts as new; the Admin wrote these, so they are not.
  assert.equal(await announcements.getByRole('img', { name: 'Neu' }).count(), 0);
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

  // The programme: the link of the section and the row of what is running both lead to the programme.
  await goHome();
  await schedule.getByText('Läuft').waitFor();
  await Promise.all([page.waitForURL('**/schedule'), schedule.getByRole('link', { name: 'Ganzes Programm' }).click()]);
  await page.getByRole('heading', { level: 1, name: 'Programm' }).waitFor();
  await goHome();
  await Promise.all([page.waitForURL('**/schedule'), schedule.getByRole('link', { name: /Mario-Kart-Turnier/ }).press('Enter')]);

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
