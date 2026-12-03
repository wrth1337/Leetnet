import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium, type Locator, type Page } from 'playwright';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openUserMenuEntry } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const isFocused = (locator: Locator) => locator.evaluate((element) => element === document.activeElement);
const radiusOf = (locator: Locator) => locator.evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius));

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

test('Kopfzeile: Benutzermenü, Aufklappmenü und mobiles Menü sind per Tastatur bedienbar, in beiden Skins.', async (t) => {
  // /test-navigation exists only in the test build (tests/fixtures/app/).
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Zwei-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, skin)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${hash}', 'cs16')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 500 } });
  await signIn(page, origin, 'Admin', 'Admin-Test-123');

  // "Mein Konto" and "Verwaltung" are in the user menu, not in the main navigation.
  const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
  assert.deepEqual(await navigation.getByRole('link').allInnerTexts(), ['Startseite', 'Chat']);
  assert.equal(await page.getByRole('button', { name: 'Menü', exact: true }).count(), 0); // narrow screens only
  const userButton = page.getByRole('button', { name: 'Benutzermenü: Admin' });
  const entry = (name: string) => page.locator('.user-menu').getByRole(name === 'Abmelden' ? 'button' : 'link', { name });
  assert.equal(await userButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await userButton.getAttribute('data-current'), 'true'); // on "Mein Konto"

  await (await interactive(userButton)).focus();
  await page.keyboard.press('Enter');
  assert.equal(await userButton.getAttribute('aria-expanded'), 'true');
  assert.equal(await entry('Mein Konto').getAttribute('aria-current'), 'page');
  await page.keyboard.press('ArrowDown');
  assert.ok(await isFocused(entry('Mein Konto')));
  await page.keyboard.press('ArrowDown');
  assert.ok(await isFocused(entry('Verwaltung')));
  await page.keyboard.press('End');
  assert.ok(await isFocused(entry('Abmelden')));
  await page.keyboard.press('ArrowDown');
  assert.ok(await isFocused(entry('Mein Konto')));
  await page.keyboard.press('Escape');
  assert.equal(await userButton.getAttribute('aria-expanded'), 'false');
  assert.ok(await isFocused(userButton));

  // The header stays visible while scrolling.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForFunction(() => window.scrollY > 0);
  assert.equal(await page.locator('.site-header').evaluate((element) => element.getBoundingClientRect().top), 0);

  await Promise.all([page.waitForURL('**/admin/settings'), openUserMenuEntry(page, 'Verwaltung')]);

  // Pills in the default skin. The main navigation changes pages without a full reload.
  await page.evaluate(() => { document.documentElement.dataset.session = 'kept'; });
  await Promise.all([page.waitForURL(`${origin}/`), navigation.getByRole('link', { name: 'Startseite' }).press('Enter')]);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.session), 'kept');
  const home = navigation.getByRole('link', { name: 'Startseite' });
  assert.equal(await home.getAttribute('aria-current'), 'page');
  assert.ok(await radiusOf(home) > 0);

  // A drop-down entry of the main navigation.
  await page.goto(`${origin}/test-navigation`);
  const dropDown = navigation.getByRole('button', { name: 'Testmenü' });
  const first = navigation.getByRole('link', { name: 'Erster Eintrag' });
  const second = navigation.getByRole('link', { name: 'Zweiter Eintrag' });
  assert.equal(await first.count(), 0);
  await (await interactive(dropDown)).focus();
  await page.keyboard.press('ArrowDown');
  assert.equal(await dropDown.getAttribute('aria-expanded'), 'true');
  assert.ok(await isFocused(first));
  await page.keyboard.press('ArrowDown');
  assert.ok(await isFocused(second));
  await page.keyboard.press('ArrowUp');
  assert.ok(await isFocused(first));
  await page.keyboard.press('Escape');
  assert.equal(await dropDown.getAttribute('aria-expanded'), 'false');
  assert.ok(await isFocused(dropDown));
  await page.keyboard.press('ArrowUp');
  assert.ok(await isFocused(second));
  await page.keyboard.press('Tab'); // leaving the menu closes it
  assert.equal(await dropDown.getAttribute('aria-expanded'), 'false');
  await dropDown.click();
  assert.equal(await dropDown.getAttribute('aria-expanded'), 'true');
  await page.mouse.click(20, 450); // outside header and drop-down
  assert.equal(await dropDown.getAttribute('aria-expanded'), 'false');

  // Narrow screen: everything sits behind the menu button; drop-downs expand inside it.
  await page.setViewportSize({ width: 390, height: 800 });
  const toggle = page.getByRole('button', { name: 'Menü', exact: true });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await dropDown.count(), 0);
  await toggle.focus();
  await page.keyboard.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Tab');
  assert.ok(await isFocused(navigation.getByRole('link', { name: 'Startseite' })));
  await page.keyboard.press('Tab');
  assert.ok(await isFocused(navigation.getByRole('link', { name: 'Chat', exact: true })));
  await page.keyboard.press('Tab');
  assert.ok(await isFocused(dropDown));
  await page.keyboard.press('Enter');
  const section = navigation.locator('.disclosure-list');
  assert.equal(await section.evaluate((element) => getComputedStyle(element).position), 'static');
  await page.keyboard.press('Tab');
  assert.ok(await isFocused(first));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'horizontal scrolling at 390 px');
  await page.keyboard.press('Escape'); // closes the section first
  assert.equal(await dropDown.getAttribute('aria-expanded'), 'false');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Escape');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.ok(await isFocused(toggle));

  // Signing out through the user menu, by keyboard.
  await page.goto(origin);
  await Promise.all([page.waitForURL(`${origin}/#login`), openUserMenuEntry(page, 'Abmelden')]);
  await page.getByRole('button', { name: 'Anmelden' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Benutzermenü:/ }).count(), 0);
  await page.goto(`${origin}/account`);
  assert.equal(await page.getByRole('button', { name: 'Anmelden' }).count(), 1);

  // CS 1.6 with an ordinary participant: square tabs and no "Verwaltung".
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, origin, 'Zweiter', 'Passwort-Zwei-1');
  assert.equal(await page.locator('html').getAttribute('data-skin'), 'cs16');
  await Promise.all([page.waitForURL(`${origin}/`), navigation.getByRole('link', { name: 'Startseite' }).press('Enter')]);
  assert.equal(await radiusOf(home), 0);
  assert.equal(await home.getAttribute('aria-current'), 'page');
  await (await interactive(page.getByRole('button', { name: 'Benutzermenü: Zweiter' }))).press('Enter');
  assert.equal(await entry('Mein Konto').count(), 1);
  assert.equal(await entry('Verwaltung').count(), 0);
});
