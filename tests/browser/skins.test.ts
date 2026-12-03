import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium, type Locator, type Page } from 'playwright';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openMainMenu, openUserMenuEntry } from '../fixtures/user-menu';

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const skinOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.skin);

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

test('Ein Konto wählt in „Mein Konto“ seinen Skin; er bleibt nach Neuladen, in der Verwaltung und für andere Konten unberührt.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Zwei-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${hash}')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  // Signed-out visitors see the default skin.
  await page.goto(origin);
  assert.equal(await skinOf(page), 'catppuccin-mocha');
  const defaultBackground = await background(page);

  await signIn(page, origin, 'Admin', 'Admin-Test-123');
  assert.equal(await skinOf(page), 'catppuccin-mocha');

  // The choice is reachable through the main navigation and works with the keyboard.
  await Promise.all([page.waitForURL('**/account'), openUserMenuEntry(page, 'Mein Konto')]);
  await page.waitForLoadState('networkidle'); // the form needs its client code before it can save
  await page.getByLabel('CS 1.6').focus();
  await page.keyboard.press('Space');
  await page.getByText('Dein Skin wurde gespeichert').waitFor();
  assert.equal(await skinOf(page), 'cs16');
  assert.notEqual(await background(page), defaultBackground);

  // The server renders the saved skin right away: it is on the very first HTML of every page.
  await page.reload();
  assert.equal(await skinOf(page), 'cs16');
  await Promise.all([page.waitForURL(`${origin}/`), page.getByRole('link', { name: 'Startseite', exact: true }).click()]);
  assert.equal(await skinOf(page), 'cs16');
  await Promise.all([page.waitForURL('**/admin/settings'), openUserMenuEntry(page, 'Verwaltung')]);
  assert.equal(await skinOf(page), 'cs16');
  assert.notEqual(await background(page), defaultBackground);

  // A second account still sees the default.
  const second = await browser.newPage();
  await signIn(second, origin, 'Zweiter', 'Passwort-Zwei-1');
  assert.equal(await skinOf(second), 'catppuccin-mocha');
  assert.equal(await background(second), defaultBackground);
});

const fontOf = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).fontFamily);
const radiusOf = (locator: Locator) => locator.evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius));

test('Der Standard-Skin Catppuccin Mocha ist modern: Inter statt Pixelschrift, abgerundete Ecken, kein horizontales Scrollen.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Zwei-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${hash}')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const fitsWidth = (label: string) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth).then((fits) => assert.ok(fits, `${label} scrolls horizontally`));
  const isInter = (family: string) => assert.ok(/Inter/.test(family) && !/Pixel/i.test(family), `font family ${family}`);

  // The sign-in page is the first thing a visitor sees: Catppuccin Mocha with Inter everywhere.
  await page.goto(origin, { waitUntil: 'networkidle' });
  assert.equal(await skinOf(page), 'catppuccin-mocha');
  assert.equal(await background(page), 'rgb(30, 30, 46)');
  for (const element of [page.getByRole('heading', { level: 1 }), page.getByRole('navigation').first().getByRole('link').first(), page.getByRole('button', { name: 'Anmelden' }), page.getByLabel('Nickname')]) {
    isInter(await fontOf(element));
  }
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.evaluate(() => document.fonts.check('600 18px Inter')), true);
  assert.ok(await radiusOf(page.getByRole('button', { name: 'Anmelden' })) > 0);
  assert.ok(await radiusOf(page.getByLabel('Nickname')) > 0);
  assert.ok(await radiusOf(page.locator('.panel').first()) > 0);

  // A new account without its own choice gets the default as well.
  const second = await browser.newPage();
  await signIn(second, origin, 'Zweiter', 'Passwort-Zwei-1');
  assert.equal(await skinOf(second), 'catppuccin-mocha');
  assert.equal(await background(second), 'rgb(30, 30, 46)');
  await second.close();

  await signIn(page, origin, 'Admin', 'Admin-Test-123');
  const views = [['Einstellungen', 'settings'], ['Teilnehmer', 'participants'], ['Rechte', 'permissions'], ['Seiten', 'pages'], ['Ankündigungen', 'announcements']] as const;
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const where = `${viewport.width}px`;
    if (viewport.width < 800) {
      await openMainMenu(page);
    }
    await Promise.all([page.waitForURL(`${origin}/`), page.getByRole('link', { name: 'Startseite', exact: true }).click()]);
    await fitsWidth(`Startseite at ${where}`);
    await Promise.all([page.waitForURL('**/account'), openUserMenuEntry(page, 'Mein Konto')]);
    await fitsWidth(`Mein Konto at ${where}`);
    await Promise.all([page.waitForURL('**/admin/settings'), openUserMenuEntry(page, 'Verwaltung')]);
    for (const [label, route] of views) {
      if (route !== 'settings') {
        await Promise.all([page.waitForURL(`**/admin/${route}`), page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: label }).click()]);
      }
      await page.waitForLoadState('networkidle');
      await fitsWidth(`${label} at ${where}`);
    }
  }

  // The dialog has rounded corners and the same font as the rest.
  await page.setViewportSize({ width: 1280, height: 800 });
  await Promise.all([page.waitForURL('**/admin/participants'), page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).click()]);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Teilnehmer anlegen' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  assert.ok(await radiusOf(dialog) > 0);
  isInter(await fontOf(dialog.getByRole('heading')));
  await page.keyboard.press('Escape');
});

test('Im CS-1.6-Skin bleibt die Pixelschrift Überschriften und der Hauptnavigation vorbehalten; Fließtext, Tabelle und Eingabefeld verwenden Inter.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const isPixel = (family: string) => assert.ok(/Arial Pixel/.test(family), `expected pixel font, got ${family}`);
  const isNormal = (family: string) => assert.ok(/Inter/.test(family) && !/Pixel/i.test(family), `expected normal font, got ${family}`);

  // Choose CS 1.6 in „Mein Konto“; the sign-in lands there.
  await signIn(page, origin, 'Admin', 'Admin-Test-123');
  await page.waitForLoadState('networkidle'); // the form needs its client code before it can save
  await page.getByLabel('CS 1.6').focus();
  await page.keyboard.press('Space');
  await page.getByText('Dein Skin wurde gespeichert').waitFor();
  assert.equal(await skinOf(page), 'cs16');

  // Startseite: heading and main navigation keep the pixel font, the paragraph does not.
  await Promise.all([page.waitForURL(`${origin}/`), page.getByRole('link', { name: 'Startseite', exact: true }).click()]);
  await page.waitForLoadState('networkidle');
  isPixel(await fontOf(page.locator('#welcome-title')));
  isPixel(await fontOf(page.getByRole('navigation').first().getByRole('link').first()));
  isNormal(await fontOf(page.locator('.welcome-copy')));

  // Verwaltung > Teilnehmer: table cell and search field use the normal font.
  await Promise.all([page.waitForURL('**/admin/settings'), openUserMenuEntry(page, 'Verwaltung')]);
  await Promise.all([page.waitForURL('**/admin/participants'), page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).click()]);
  await page.waitForLoadState('networkidle');
  await page.locator('table.data-table td').first().waitFor();
  isNormal(await fontOf(page.locator('table.data-table td').first()));
  isNormal(await fontOf(page.getByLabel('Suche nach Name oder Nickname')));
  isPixel(await fontOf(page.getByRole('heading', { level: 1 })));
});
