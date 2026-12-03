import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium, type Locator } from 'playwright';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openMainMenu } from '../fixtures/user-menu';

const box = async (locator: Locator) => {
  const bounds = await locator.boundingBox();
  assert.ok(bounds);
  return bounds;
};

test('Die Startseite zeigt Klartext-Auszüge und beginnt in beiden Skins mit zwei bündigen Spalten, schmal mit einer.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  // Long announcements make the right column much taller than the welcome text.
  const announcement = `Die Liste hängt an der **Theke**.\n\n- Margherita 8 €\n- Salami 9 €\n\nMehr in der [Küche](/pages/1). ${'Bitte rechnet passend ab. '.repeat(12)}`;
  const body = `## Netzwerk\n\nJeder Platz hat **einen** Gigabit-Port. ${'Bitte nur eigene Kabel verwenden. '.repeat(12)}`;
  await installation.sql(`
    INSERT INTO announcements (author_id, title, body) SELECT id, 'Pizza bis 19 Uhr bestellen', '${announcement}' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO announcements (author_id, title, body) SELECT id, 'Getränke am Eingang', '${announcement}' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO pages (author_id, title, body) SELECT id, 'Netzwerk und Strom', '${body}' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO pages (author_id, title, body) SELECT id, 'Hausordnung', 'Bitte sauber halten.' FROM accounts WHERE nickname = 'Admin';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  const welcome = page.locator('.welcome');
  const announcements = page.getByRole('region', { name: 'Ankündigungen' });
  const pages = page.getByRole('region', { name: 'Seiten' });

  for (const skin of ['catppuccin-mocha', 'cs16']) {
    await installation.sql(`UPDATE accounts SET skin = '${skin}' WHERE nickname = 'Admin'`);
    for (const width of [1280, 390]) {
      const where = `${skin} at ${width}px`;
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin}/account`);
      if (width < 800) await openMainMenu(page);
      await Promise.all([page.waitForURL(`${origin}/`), page.getByRole('link', { name: 'Startseite', exact: true }).click()]);
      await pages.waitFor();
      await page.evaluate(() => document.fonts.ready);
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/home-${skin}-${width}.png`, fullPage: true });

      assert.equal(await page.evaluate(() => document.documentElement.dataset.skin), skin);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${where} scrolls horizontally`);

      const [top, right, below] = [await box(welcome), await box(announcements), await box(pages)];
      if (width >= 800) {
        assert.ok(Math.abs(top.y - right.y) <= 1, `${where}: the columns start at ${top.y} and ${right.y}`);
        assert.ok(right.x > top.x + top.width, `${where}: announcements are not the second column`);
        const gap = below.y - (top.y + top.height);
        assert.ok(gap >= 0 && gap <= 60, `${where}: ${gap}px between welcome text and pages`);
      } else {
        assert.ok(top.y + top.height <= right.y && right.y + right.height <= below.y, `${where}: welcome, announcements, pages are not stacked`);
      }
    }
  }

  assert.doesNotMatch(await page.locator('main').innerText(), /künftig/);
  const previews = await page.locator('.announcement .excerpt, .page-preview .excerpt').allInnerTexts();
  assert.equal(previews.length, 4);
  for (const preview of previews) assert.doesNotMatch(preview, /\*\*|##|\]\(/);
  assert.ok(previews.includes('Bitte sauber halten.'), previews.join('\n'));
  const shortened = previews.filter((preview) => preview !== 'Bitte sauber halten.');
  // Shortened between words: every preview ends with a whole word of the text, then "…".
  for (const preview of shortened) assert.match(preview, /(^| )(Die|Liste|Bitte|rechnet|passend|ab|nur|eigene|Kabel|verwenden)…$/);
});
