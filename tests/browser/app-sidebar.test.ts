import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { mainNavigation } from '../fixtures/navigation';
import { interactive, openAdminArea, openUserMenuEntry } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';
import { version } from '../../package.json';

const isFocused = (locator: Locator) => locator.evaluate((element) => element === document.activeElement);
const radiusOf = (locator: Locator) => locator.evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius));
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;
const fitsWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

test('Sidebar: navigation, administration, user menu and mobile view work by keyboard, in both skins.', async (t) => {
  // /test-navigation exists only in the test build (tests/fixtures/app/).
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Zwei-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, skin)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${hash}', 'cs16')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 500 } });
  await signIn(page, origin, 'Admin', 'Admin-Test-123');

  const sidebar = page.locator('.app-sidebar');
  const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
  const admin = page.getByRole('navigation', { name: 'Verwaltung' });
  assert.deepEqual(await navigation.getByRole('link').allInnerTexts(), mainNavigation);
  assert.deepEqual(await admin.getByRole('link').allInnerTexts(),
    ['Einstellungen', 'Teilnehmer', 'Rechte', 'Chaträume', 'Dateiablage', 'Seiten', 'Ankündigungen', 'Beamer-Ansicht']);
  assert.equal(await page.getByRole('button', { name: 'Menü', exact: true }).count(), 0); // narrow screens only
  assert.equal(await page.getByRole('banner').count(), 0);
  assert.equal(await sidebar.locator('footer').innerText(), `Leetnet ${version}`);
  assert.equal(await page.locator('footer').count(), 1);

  // The content surface takes the whole width next to the sidebar.
  const [side, content] = [await boxOf(sidebar), await boxOf(page.locator('.app-content'))];
  assert.equal(side.width, 240);
  assert.equal(content.x, side.x + side.width);
  assert.equal(content.y, 8);
  const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
  assert.equal(content.x + content.width, clientWidth - 8);

  // The user menu at the bottom opens upwards; "Administration" is no longer one of its entries.
  const userButton = page.getByRole('button', { name: 'Benutzermenü: Admin' });
  const entry = (name: string) => page.locator('.user-menu').getByRole(name === 'Abmelden' ? 'button' : 'link', { name });
  assert.equal(await userButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await userButton.getAttribute('data-current'), 'true'); // on "My account"
  await (await interactive(userButton)).focus();
  await page.keyboard.press('Enter');
  assert.equal(await userButton.getAttribute('aria-expanded'), 'true');
  assert.equal(await entry('Mein Konto').getAttribute('aria-current'), 'page');
  assert.equal(await entry('Verwaltung').count(), 0);
  const [menu, opener] = [await boxOf(page.locator('.user-menu .disclosure-list')), await boxOf(userButton)];
  assert.ok(menu.y >= 0 && menu.y + menu.height <= opener.y, 'the menu does not open above its button');
  await page.keyboard.press('ArrowDown');
  assert.ok(await isFocused(entry('Mein Konto')));
  await page.keyboard.press('End');
  assert.ok(await isFocused(entry('Abmelden')));
  await page.keyboard.press('ArrowDown');
  assert.ok(await isFocused(entry('Mein Konto')));
  await page.keyboard.press('Escape');
  assert.equal(await userButton.getAttribute('aria-expanded'), 'false');
  assert.ok(await isFocused(userButton));

  // The sidebar stays in place while the page scrolls.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForFunction(() => window.scrollY > 0);
  // A page of a fractional height leaves a fraction of a pixel when scrolled to its end.
  assert.ok(Math.abs((await boxOf(sidebar)).y) < 1, 'the sidebar scrolled away');
  const bottom = await boxOf(userButton);
  assert.ok(bottom.y + bottom.height <= 500, 'the user menu left the window');

  // "Administration" marks the open view.
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await page.getByRole('heading', { level: 1, name: 'Einstellungen' }).waitFor();
  assert.equal(await admin.getByRole('link', { name: 'Einstellungen' }).getAttribute('aria-current'), 'page');

  // Rounded entries in the default skin. The main navigation changes pages without a full reload.
  await page.evaluate(() => { document.documentElement.dataset.session = 'kept'; });
  const home = navigation.getByRole('link', { name: 'Startseite' });
  await Promise.all([page.waitForURL(`${origin}/`), (await interactive(home)).press('Enter')]);
  await page.locator('.home-view').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.session), 'kept');
  assert.equal(await home.getAttribute('aria-current'), 'page');
  assert.ok(await radiusOf(home) > 0);

  // A page with subpages stays a link and has a button that shows them below it. It starts open on one of them.
  await page.goto(`${origin}/test-navigation`);
  const expand = await interactive(navigation.getByRole('button', { name: 'Unterseiten von „Testmenü“' }));
  const parent = navigation.getByRole('link', { name: 'Testmenü', exact: true });
  const first = navigation.getByRole('link', { name: 'Erster Eintrag' });
  const second = navigation.getByRole('link', { name: 'Zweiter Eintrag' });
  assert.equal(await expand.getAttribute('aria-expanded'), 'true');
  assert.equal(await second.getAttribute('aria-current'), 'page');
  assert.ok((await boxOf(first)).x >= (await boxOf(parent)).x + 24, 'subpages are not indented');
  await expand.focus();
  await page.keyboard.press('Enter');
  assert.equal(await expand.getAttribute('aria-expanded'), 'false');
  assert.equal(await first.count(), 0);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  assert.ok(await isFocused(first));

  // Narrow screen: only the bar shows; everything else sits behind the menu button.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`${origin}/account`);
  const toggle = await interactive(page.getByRole('button', { name: 'Menü', exact: true }));
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await navigation.count(), 0);
  assert.equal(await userButton.count(), 0);
  assert.equal((await boxOf(page.locator('.app-content'))).x, 0);
  assert.ok(await fitsWidth(page), 'horizontal scrolling at 390 px');

  await toggle.focus();
  await page.keyboard.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  const startLink = navigation.getByRole('link', { name: 'Startseite' });
  assert.ok(await isFocused(startLink), 'the focus does not move into the sidebar');
  assert.ok(await fitsWidth(page), 'horizontal scrolling with the open sidebar');
  await page.keyboard.press('Escape');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.ok(await isFocused(toggle));
  assert.equal(await navigation.count(), 0);

  await page.keyboard.press('Enter');
  await userButton.press('Enter');
  await page.keyboard.press('Escape'); // closes the user menu first
  assert.equal(await userButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await page.mouse.click(370, 400); // beside the sidebar
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.ok(await isFocused(toggle));

  await toggle.press('Enter');
  await Promise.all([page.waitForURL(`${origin}/chat`), startLink.page().getByRole('link', { name: 'Chat', exact: true }).press('Enter')]);
  await page.getByRole('region', { name: 'Chats' }).waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await navigation.count(), 0);

  // Signing out through the user menu, by keyboard.
  await Promise.all([page.waitForURL(`${origin}/#login`), openUserMenuEntry(page, 'Abmelden')]);
  await page.getByRole('button', { name: 'Anmelden' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Benutzermenü:/ }).count(), 0);
  assert.equal(await toggle.count(), 0);
  assert.equal(await page.getByRole('link', { name: 'Anmeldung' }).count(), 1);
  await page.goto(`${origin}/account`);
  assert.equal(await page.getByRole('button', { name: 'Anmelden' }).count(), 1);

  // CS 1.6 with an ordinary participant: square entries and no "Administration".
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, origin, 'Zweiter', 'Passwort-Zwei-1');
  assert.equal(await page.locator('html').getAttribute('data-skin'), 'cs16');
  await Promise.all([page.waitForURL(`${origin}/`), (await interactive(home)).press('Enter')]);
  await page.locator('.home-view').waitFor();
  assert.equal(await radiusOf(home), 0);
  assert.equal(await home.getAttribute('aria-current'), 'page');
  assert.equal(await admin.count(), 0);
});
