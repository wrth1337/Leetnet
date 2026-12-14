import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSidebar, openUserMenuEntry, openAdminArea, skinInUserMenu } from '../fixtures/user-menu';

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const skinOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.skin);

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

test('An account chooses its skin in "My account"; it persists after reload, in the administration, and leaves other accounts untouched.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Zwei-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${hash}')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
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
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  assert.equal(await skinOf(page), 'cs16');
  assert.notEqual(await background(page), defaultBackground);

  // A second account still sees the default.
  const second = await browser.newPage();
  await signIn(second, origin, 'Zweiter', 'Passwort-Zwei-1');
  assert.equal(await skinOf(second), 'catppuccin-mocha');
  assert.equal(await background(second), defaultBackground);
});

test('The user menu chooses the skin at once and saves it; if saving fails the old one stays and a toast says so.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Admin', 'Admin-Test-123');
  const stored = () => installation.sql(`SELECT skin FROM accounts WHERE nickname = 'Admin'`);

  await Promise.all([page.waitForURL('**/account'), openUserMenuEntry(page, 'Mein Konto')]);
  await page.waitForLoadState('networkidle');
  const saved = page.waitForResponse('**/account/skin');
  await (await skinInUserMenu(page, 'MMO')).press('Enter');
  await saved;
  assert.equal(await skinOf(page), 'mmo');
  assert.equal(await stored(), 'mmo');
  // "My account" shows the same choice without loading again.
  assert.ok(await page.locator('.skin-option').getByRole('radio', { name: 'MMO' }).isChecked());

  await page.route('**/account/skin', (route) => route.abort());
  await (await skinInUserMenu(page, 'RTS')).press('Enter');
  await page.getByText('Der Server ist nicht erreichbar').waitFor();
  assert.equal(await skinOf(page), 'mmo');
  assert.equal(await stored(), 'mmo');
  assert.ok(await (await skinInUserMenu(page, 'MMO')).isChecked());

  await page.unroute('**/account/skin');
  await page.reload();
  assert.equal(await skinOf(page), 'mmo');
});

const fontOf = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).fontFamily);
const radiusOf = (locator: Locator) => locator.evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius));

test('The default skin Catppuccin Mocha is modern: Inter instead of pixel font, rounded corners, no horizontal scrolling.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Zwei-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${hash}')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const fitsWidth = (label: string) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth).then((fits) => assert.ok(fits, `${label} scrolls horizontally`));
  const isInter = (family: string) => assert.ok(/Inter/.test(family) && !/Pixel/i.test(family), `font family ${family}`);

  // The sign-in page is the first thing a visitor sees: Catppuccin Mocha with Inter everywhere.
  await page.goto(origin, { waitUntil: 'networkidle' });
  assert.equal(await skinOf(page), 'catppuccin-mocha');
  assert.equal(await background(page), 'rgb(17, 17, 27)');
  for (const element of [page.getByRole('heading', { level: 1 }), page.getByRole('navigation').first().getByRole('link').first(), page.getByRole('button', { name: 'Anmelden' }), page.getByLabel('Nickname')]) {
    isInter(await fontOf(element));
  }
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.evaluate(() => document.fonts.check('600 18px Inter')), true);
  assert.ok(await radiusOf(page.getByRole('button', { name: 'Anmelden' })) > 0);
  assert.ok(await radiusOf(page.getByLabel('Nickname')) > 0);
  assert.ok(await radiusOf(page.locator('.card').first()) > 0);

  // A new account without its own choice gets the default as well.
  const second = await browser.newPage();
  await signIn(second, origin, 'Zweiter', 'Passwort-Zwei-1');
  assert.equal(await skinOf(second), 'catppuccin-mocha');
  assert.equal(await background(second), 'rgb(17, 17, 27)');
  await second.close();

  await signIn(page, origin, 'Admin', 'Admin-Test-123');
  const views = [['Einstellungen', 'settings'], ['Teilnehmer', 'participants'], ['Rechte', 'permissions'], ['Seiten', 'pages'], ['Ankündigungen', 'announcements']] as const;
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const where = `${viewport.width}px`;
    if (viewport.width < 800) {
      await openSidebar(page);
    }
    await Promise.all([page.waitForURL(`${origin}/`), page.getByRole('link', { name: 'Startseite', exact: true }).click()]);
    await fitsWidth(`Startseite at ${where}`);
    await Promise.all([page.waitForURL('**/account'), openUserMenuEntry(page, 'Mein Konto')]);
    await fitsWidth(`Mein Konto at ${where}`);
    await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
    for (const [label, route] of views) {
      if (route !== 'settings') {
        await openSidebar(page);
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

test('In the CS 1.6 skin the pixel font is reserved for headings and the brand; navigation, body text, list and input field use Inter.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const isPixel = (family: string) => assert.ok(/Arial Pixel/.test(family), `expected pixel font, got ${family}`);
  const isNormal = (family: string) => assert.ok(/Inter/.test(family) && !/Pixel/i.test(family), `expected normal font, got ${family}`);

  // Choose CS 1.6 in "My account"; the sign-in lands there.
  await signIn(page, origin, 'Admin', 'Admin-Test-123');
  await page.waitForLoadState('networkidle'); // the form needs its client code before it can save
  await page.getByLabel('CS 1.6').focus();
  await page.keyboard.press('Space');
  await page.getByText('Dein Skin wurde gespeichert').waitFor();
  assert.equal(await skinOf(page), 'cs16');

  // Startseite: heading and LAN name use the pixel font, the sidebar entries and the paragraph do not.
  await Promise.all([page.waitForURL(`${origin}/`), page.getByRole('link', { name: 'Startseite', exact: true }).click()]);
  await page.waitForLoadState('networkidle');
  isPixel(await fontOf(page.getByRole('heading', { level: 1 })));
  isPixel(await fontOf(page.locator('.brand-name')));
  // No gap before "A": it starts as close to its left neighbour as "E" does ("LAN", not "L AN").
  const [a, e] = await page.locator('.brand-name').evaluate(async (element) => {
    const font = `64px ${getComputedStyle(element).fontFamily}`;
    await document.fonts.load(font);
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = font;
    return ['A', 'E'].map((letter) => context.measureText(letter).actualBoundingBoxLeft);
  });
  assert.equal(a, e);
  isNormal(await fontOf(page.getByRole('navigation').first().getByRole('link').first()));
  isNormal(await fontOf(page.locator('.home-view .view-eyebrow')));

  // Verwaltung > Teilnehmer: list row and search field use the normal font.
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await Promise.all([page.waitForURL('**/admin/participants'), page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).click()]);
  await page.waitForLoadState('networkidle');
  await page.locator('.list-row-title').first().waitFor();
  isNormal(await fontOf(page.locator('.list-row-title').first()));
  isNormal(await fontOf(page.getByLabel('Suche nach Name oder Nickname')));
  isPixel(await fontOf(page.getByRole('heading', { level: 1 })));
});

const lookOf = (locator: Locator) => locator.evaluate((element) => {
  const style = getComputedStyle(element);
  return { appearance: style.appearance, radius: style.borderTopLeftRadius, dot: style.backgroundImage };
});
const colorOf = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).color);

test("In the CS 1.6 skin, checkboxes and radios are round buttons with a dot and can be toggled by keyboard; Catppuccin Mocha keeps the browser's.", async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO groups (name) VALUES ('Küche')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await signIn(page, origin, 'Admin', 'Admin-Test-123');

  // The skin is chosen under the user menu → "My account".
  const openAccount = async () => {
    await Promise.all([page.waitForURL('**/account'), openUserMenuEntry(page, 'Mein Konto')]);
    await page.waitForLoadState('networkidle');
  };
  const openRights = async () => {
    await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
    await Promise.all([
      page.waitForURL('**/admin/permissions'),
      page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Rechte' }).press('Enter'),
    ]);
    await page.waitForLoadState('networkidle');
  };
  const choose = async (label: string) => {
    await page.getByRole('radio', { name: label }).focus();
    await page.keyboard.press('Space');
    await page.getByText('Dein Skin wurde gespeichert').waitFor();
  };

  await openAccount();
  const chosen = page.getByRole('radio', { name: 'CS 1.6' });
  const other = page.getByRole('radio', { name: 'Catppuccin Mocha' });
  assert.equal((await lookOf(other)).appearance, 'auto');
  await choose('CS 1.6');
  assert.deepEqual({ ...await lookOf(other) }, { appearance: 'none', radius: '50%', dot: 'none' });
  assert.match((await lookOf(chosen)).dot, /radial-gradient/);
  // The visible label of the chosen radio is golden too, the other one is not.
  const label = (name: string) => page.locator('.skin-option-label').filter({ hasText: name });
  assert.equal(await colorOf(label('CS 1.6')), 'rgb(233, 201, 135)');
  assert.notEqual(await colorOf(label('Catppuccin Mocha')), 'rgb(233, 201, 135)');

  // A right is switched with the keyboard under Verwaltung → Rechte; the checkbox stays a checkbox.
  await openRights();
  const grant = page.getByRole('checkbox', { name: 'Küche: Ankündigungen veröffentlichen' });
  const granted = () => installation.sql(`SELECT count(*) FROM group_grants gg JOIN groups g ON g.id = gg.group_id
    WHERE g.name = 'Küche' AND gg.action_key = 'announcements.publish'`);
  assert.deepEqual(await lookOf(grant), { appearance: 'none', radius: '50%', dot: 'none' });
  await grant.focus();
  assert.equal(await grant.evaluate((element) => getComputedStyle(element).outlineStyle), 'solid');
  await page.keyboard.press('Space');
  await page.getByText('Die Freigabe für „Küche“ wurde gespeichert.').waitFor();
  assert.equal(await grant.isChecked(), true);
  assert.match((await lookOf(grant)).dot, /radial-gradient/);
  assert.equal(await granted(), '1');
  // The message of the first change stays, so the second one is awaited at its request.
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === 'POST'),
    page.keyboard.press('Space'),
  ]);
  assert.equal(await grant.isChecked(), false);
  assert.equal(await granted(), '0');
  assert.equal((await lookOf(grant)).dot, 'none');

  // Back to the default skin: the browser draws both again.
  await openAccount();
  await choose('Catppuccin Mocha');
  assert.equal((await lookOf(other)).appearance, 'auto');
  await openRights();
  assert.equal((await lookOf(grant)).appearance, 'auto');
});

const backgroundOf = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).backgroundColor);

test('The MMO skin is selectable in "My account" with a preview: golden serif headings, red primary button, local font.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== origin) foreign.push(request.url());
  });
  await signIn(page, origin, 'Admin', 'Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), openUserMenuEntry(page, 'Mein Konto')]);
  await page.waitForLoadState('networkidle');

  // The preview shows the skin before it is chosen: its own surface and its red button.
  const preview = page.locator(".skin-preview[data-skin='mmo']");
  assert.equal(await backgroundOf(preview), 'rgb(11, 10, 8)');
  assert.equal(await backgroundOf(preview.locator('.skin-preview-button')), 'rgb(117, 21, 15)');

  await page.getByRole('radio', { name: 'MMO' }).focus();
  await page.keyboard.press('Space');
  await page.getByText('Dein Skin wurde gespeichert').waitFor();
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await skinOf(page), 'mmo');
  assert.equal(await installation.sql(`SELECT skin FROM accounts WHERE nickname = 'Admin'`), 'mmo');
  assert.equal(await background(page), 'rgb(11, 10, 8)');

  const heading = page.getByRole('heading', { level: 1 });
  assert.match(await fontOf(heading), /Marcellus/);
  assert.equal(await colorOf(heading), 'rgb(242, 201, 76)');
  assert.match(await fontOf(page.getByRole('radio', { name: 'MMO' })), /Inter/);
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.evaluate(() => document.fonts.check('22px Marcellus')), true);

  const primary = page.locator('.button-primary').first();
  assert.equal(await backgroundOf(primary), 'rgb(117, 21, 15)');
  assert.equal(await colorOf(primary), 'rgb(255, 215, 94)');
  assert.deepEqual(foreign, []);

  // At 390 px nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
});

test('The RTS skin is selectable in "My account" with a preview: golden capital headings, blue primary button, local font.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== origin) foreign.push(request.url());
  });
  await signIn(page, origin, 'Admin', 'Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), openUserMenuEntry(page, 'Mein Konto')]);
  await page.waitForLoadState('networkidle');

  // The preview shows the skin before it is chosen: its own surface and its blue button.
  const preview = page.locator(".skin-preview[data-skin='rts']");
  assert.equal(await backgroundOf(preview), 'rgb(12, 14, 17)');
  assert.equal(await backgroundOf(preview.locator('.skin-preview-button')), 'rgb(27, 47, 158)');

  await page.getByRole('radio', { name: 'RTS' }).focus();
  await page.keyboard.press('Space');
  await page.getByText('Dein Skin wurde gespeichert').waitFor();
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await skinOf(page), 'rts');
  assert.equal(await installation.sql(`SELECT skin FROM accounts WHERE nickname = 'Admin'`), 'rts');
  assert.equal(await background(page), 'rgb(12, 14, 17)');

  const heading = page.getByRole('heading', { level: 1 });
  assert.match(await fontOf(heading), /Cinzel/);
  assert.equal(await colorOf(heading), 'rgb(252, 211, 18)');
  assert.match(await fontOf(page.getByRole('radio', { name: 'RTS' })), /Inter/);
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.evaluate(() => document.fonts.check('700 22px Cinzel')), true);

  const primary = page.locator('.button-primary').first();
  assert.equal(await backgroundOf(primary), 'rgb(27, 47, 158)');
  assert.equal(await colorOf(primary), 'rgb(255, 216, 74)');
  assert.deepEqual(foreign, []);

  // At 390 px nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
});
