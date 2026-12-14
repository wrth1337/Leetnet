import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSidebar, openUserMenuEntry } from '../fixtures/user-menu';

test('The page frame uses large screens, stays without horizontal scrolling on narrow ones and limits page text.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const longBody = `Steckdosen am Tisch, Kabelbinder im Rack. ${'Lange Zeile ohne Umbruch '.repeat(60)}`;
  await installation.sql(`
    INSERT INTO pages (author_id, title, body) SELECT id, 'Netzwerk und Strom', '${longBody}' FROM accounts WHERE nickname = 'Admin';
  `);
  const pageId = await installation.sql("SELECT id FROM pages WHERE title = 'Netzwerk und Strom'");
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  const routes = [
    { path: '/', heading: 'Startseite' },
    { path: `/pages/${pageId}`, heading: 'Netzwerk und Strom' },
    { path: '/admin/participants', heading: 'Teilnehmer' },
  ];

  for (const width of [1920, 1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of routes) {
      await page.goto(`${origin}${route.path}`);
      await page.locator('main').waitFor();

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      assert.ok(
        overflow.scrollWidth <= overflow.clientWidth,
        `${route.path} scrolls horizontally at ${width} px (${overflow.scrollWidth} > ${overflow.clientWidth})`,
      );

      // Narrow screens keep the main navigation behind the menu button.
      if (width < 800) {
        await openSidebar(page);
      }
      const navigationLinks = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link');
      const linkCount = await navigationLinks.count();
      assert.ok(linkCount >= 1, `Navigation is missing at ${width} px on ${route.path}`);
      for (let index = 0; index < linkCount; index += 1) {
        const box = await navigationLinks.nth(index).boundingBox();
        assert.ok(box, `Navigation link ${index} is not visible at ${width} px on ${route.path}`);
        assert.ok(box.x >= 0 && box.x + box.width <= width, `Navigation link ${index} is outside the window at ${width} px`);
      }
    }

    if (width === 1920) {
      const content = (await page.locator('.app-content').boundingBox())!;
      const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
      assert.ok(content.x === 240 && content.x + content.width === clientWidth - 8,
        `The content area spans from ${content.x} to ${content.x + content.width} px at 1920 px`);
    }

    if (width >= 1280) {
      await page.goto(`${origin}/pages/${pageId}`);
      const [area, article] = [(await page.locator('.app-content').boundingBox())!, (await page.locator('.view-article').boundingBox())!];
      const [left, right] = [article.x - area.x, area.x + area.width - article.x - article.width];
      assert.ok(Math.abs(left - right) <= 2, `The page is not centred at ${width} px: left ${left} px, right ${right} px`);
      const measure = await page.locator('.content-body').evaluate((element) => {
        const probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;visibility:hidden;width:75ch';
        element.appendChild(probe);
        const limit = probe.getBoundingClientRect().width;
        probe.remove();
        return { bodyWidth: element.getBoundingClientRect().width, limit };
      });
      assert.ok(
        measure.bodyWidth <= measure.limit + 1,
        `Page text is ${measure.bodyWidth} px wide at ${width} px, allowed are ${measure.limit} px (75 characters)`,
      );
    }
  }

  // Navigation stays usable on the narrowest width.
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(origin);
  await Promise.all([
    page.waitForURL('**/account'),
    openUserMenuEntry(page, 'Mein Konto'),
  ]);
  assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1);
});
