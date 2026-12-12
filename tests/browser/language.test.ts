import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { hashPassword } from '../../src/server/accounts/password';
import { launchChromium } from '../fixtures/browser';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Zwei-1';
const languageOf = (page: Page) => page.evaluate(() => document.documentElement.lang);
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null);

async function signIn(page: Page, origin: string, labels: { password: string }) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Zweiter');
  await page.getByLabel(labels.password).fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel(labels.password).press('Enter')]);
}

test('Die Sprache lässt sich per Tastatur umschalten und gilt nach Neuladen und auf einem zweiten Gerät.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${await hashPassword(password)}')`);
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, { password: 'Passwort' });
  assert.equal(await languageOf(page), 'de');

  // The switch sits in the sidebar; the keyboard reaches it and the focus is back on it afterwards.
  const english = page.getByRole('group', { name: 'Sprache' }).getByRole('button', { name: 'English', exact: true });
  await (await interactive(english)).focus();
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Files', exact: true }).waitFor();
  assert.equal(await languageOf(page), 'en');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'English');
  assert.equal(await page.getByRole('button', { name: 'English', exact: true }).getAttribute('aria-pressed'), 'true');

  await page.reload();
  assert.equal(await languageOf(page), 'en');
  await page.getByRole('link', { name: 'Home', exact: true }).waitFor();

  // A second device of the same account, with a German browser.
  const secondDevice = await browser.newPage();
  await signIn(secondDevice, origin, { password: 'Passwort' });
  assert.equal(await languageOf(secondDevice), 'en');

  // "Mein Konto" offers the same choice, saves it at once and says so in the new language.
  const german = page.getByRole('radio', { name: 'Deutsch', exact: true });
  await (await interactive(german)).focus();
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Space')]);
  await page.getByText('Deine Sprache wurde gespeichert und gilt auf allen Geräten.').waitFor();
  assert.equal(await languageOf(page), 'de');
  assert.ok(await german.isChecked());
});

test('Abgemeldet entscheidet die Browsersprache, bis auf der Anmeldung eine Sprache gewählt wird.', async (t) => {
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

  const german = page.getByRole('button', { name: 'Deutsch', exact: true });
  await (await interactive(german)).focus();
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
  await page.getByRole('region', { name: 'Anmeldung' }).waitFor();
  assert.equal(await languageOf(page), 'de');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Deutsch');

  // The account takes the choice over, and the sidebar of a narrow screen shows the switch in its menu.
  await signIn(page, origin, { password: 'Passwort' });
  assert.equal(await languageOf(page), 'de');
  await openSidebar(page);
  const english = page.getByRole('button', { name: 'English', exact: true });
  await (await interactive(english)).focus();
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
  // The menu opens again so the focus can return to the switch.
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'English');
  assert.equal(await focused(page), 'English');
  assert.equal(await languageOf(page), 'en');
});

test('Ein Konto ohne Wahl speichert auch die Sprache, die der Browser schon zeigt.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${await hashPassword(password)}')`);
  const stored = () => installation.sql("SELECT coalesce(language, 'none') FROM accounts WHERE nickname = 'Zweiter'");
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, { password: 'Password' });
  assert.equal(await stored(), 'none');

  const english = page.getByRole('button', { name: 'English', exact: true });
  await Promise.all([page.waitForEvent('load'), (await interactive(english)).press('Enter')]);
  assert.equal(await stored(), 'en');

  // The same in "Mein Konto", where the option is already selected.
  await installation.sql("UPDATE accounts SET language = NULL WHERE nickname = 'Zweiter'");
  await page.reload();
  const option = page.getByRole('radio', { name: 'English', exact: true });
  await Promise.all([page.waitForEvent('load'), (await interactive(option)).press('Space')]);
  assert.equal(await stored(), 'en');
});

test('Der Browser lädt nur die Texte der Sprache, die die Seite zeigt.', async (t) => {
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
