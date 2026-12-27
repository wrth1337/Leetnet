import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { hashPassword } from '../../src/server/accounts/password';
import { launchChromium } from '../fixtures/browser';
import { interactive, languageInUserMenu } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Zwei-1';
const languageOf = (page: Page) => page.evaluate(() => document.documentElement.lang);
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null);
// The signed-in choice gives the focus back to the user menu.
const onUserMenu = (page: Page) => page.waitForFunction(() => /^(Benutzermenü|User menu):/.test(document.activeElement?.getAttribute('aria-label') ?? ''));

async function signIn(page: Page, origin: string, labels: { password: string }) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Zweiter');
  await page.getByLabel(labels.password).fill(password);
  await Promise.all([page.waitForNavigation(), page.getByLabel(labels.password).press('Enter')]);
  // The tests go on from "My account".
  await page.goto(new URL('/account', origin).href);
}

test('The language can be switched by keyboard and still applies after reloading and on a second device.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${await hashPassword(password)}')`);
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, { password: 'Passwort' });
  assert.equal(await languageOf(page), 'de');

  // The choice sits in the user menu; the keyboard reaches it and the focus is back on the menu afterwards.
  const english = await languageInUserMenu(page, 'English');
  await english.focus();
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Files', exact: true }).waitFor();
  assert.equal(await languageOf(page), 'en');
  await onUserMenu(page);
  assert.ok(await (await languageInUserMenu(page, 'English')).isChecked());
  await page.keyboard.press('Escape');

  await page.reload();
  assert.equal(await languageOf(page), 'en');
  await page.getByRole('link', { name: 'Home', exact: true }).waitFor();

  // A second device of the same account, with a German browser.
  const secondDevice = await browser.newPage();
  await signIn(secondDevice, origin, { password: 'Passwort' });
  assert.equal(await languageOf(secondDevice), 'en');

  // "My account" offers the same choice, saves it at once and says so in the new language.
  await (await interactive(page.getByRole('combobox', { name: 'Language' }))).press('Enter');
  await page.keyboard.press('Home');
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
  await page.getByText('Deine Sprache wurde gespeichert und gilt auf allen Geräten.').waitFor();
  assert.equal(await languageOf(page), 'de');
  assert.equal((await page.getByRole('combobox', { name: 'Sprache' }).innerText()).trim(), 'Deutsch');
});

test('Signed out, the browser language decides until a language is chosen at the sign-in.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${await hashPassword(password)}')`);
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 390, height: 800 } });
  await page.goto(origin);
  assert.equal(await languageOf(page), 'en');
  await page.getByRole('heading', { name: 'Your portal for the LAN party.' }).waitFor();
  await page.getByRole('region', { name: 'Sign in' }).getByLabel('Password').waitFor();

  await (await interactive(page.getByRole('button', { name: 'Language: English' }))).press('Enter');
  await page.getByRole('radio', { name: 'Deutsch', exact: true }).focus();
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
  await page.getByRole('region', { name: 'Anmeldung' }).waitFor();
  assert.equal(await languageOf(page), 'de');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Sprache: Deutsch');

  // The account takes the choice over, and on a narrow screen the user menu sits behind the menu button.
  await signIn(page, origin, { password: 'Passwort' });
  assert.equal(await languageOf(page), 'de');
  const english = await languageInUserMenu(page, 'English');
  await english.focus();
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
  // The sidebar opens again so the focus can return to the user menu.
  await onUserMenu(page);
  assert.equal(await focused(page), 'User menu: Zweiter');
  assert.equal(await languageOf(page), 'en');
});

test('An account without a choice also saves the language the browser already shows.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${await hashPassword(password)}')`);
  const stored = () => installation.sql("SELECT coalesce(language, 'none') FROM accounts WHERE nickname = 'Zweiter'");
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, { password: 'Password' });
  assert.equal(await stored(), 'none');

  const english = await languageInUserMenu(page, 'English');
  await Promise.all([page.waitForEvent('load'), english.press('Enter')]);
  assert.equal(await stored(), 'en');

  // The same in "My account", where the language is already selected.
  await installation.sql("UPDATE accounts SET language = NULL WHERE nickname = 'Zweiter'");
  await page.reload();
  await (await interactive(page.getByRole('combobox', { name: 'Language' }))).press('Enter');
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
  assert.equal(await stored(), 'en');
});

test('The browser loads only the texts of the language the page shows.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium();
  t.after(() => browser.close());
  // One sentence of each language as markers; both are part of the module that holds all texts of that language.
  const markers = { de: 'Willkommen im LAN', en: 'Your portal for the LAN party.' };
  for (const [locale, shown, other] of [['de-DE', 'de', 'en'], ['en-US', 'en', 'de']] as const) {
    const page = await browser.newPage({ locale });
    const scripts: Promise<string>[] = [];
    page.on('response', (response) => {
      if (response.request().resourceType() === 'script') scripts.push(response.text());
    });
    await page.goto(origin, { waitUntil: 'networkidle' });
    const loaded = (await Promise.all(scripts)).join('\n');
    assert.ok(loaded.includes(markers[shown]), `${shown}: its own texts are loaded`);
    assert.ok(!loaded.includes(markers[other]), `${shown}: the texts of ${other} are not loaded`);
    await page.close();
  }
});
