import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openUserMenuEntry, openAdminArea } from '../fixtures/user-menu';
import { version } from '../../package.json';

test('After renaming, the LAN name appears in a second browser too.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const firstBrowser = await launchChromium({ executablePath });
  t.after(() => firstBrowser.close());
  const page = await firstBrowser.newPage();

  await page.goto(origin);
  await page.waitForFunction(() => document.title === 'Leetnet');
  assert.equal(await page.getByRole('link', { name: 'Leetnet – zur Startseite' }).count(), 1);
  assert.match(await page.locator('main').innerText(), /Leetnet bringt alles zusammen/);
  assert.equal((await page.locator('footer').innerText()).trim(), `Leetnet ${version}`);

  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);

  const input = page.getByLabel('LAN-Name');
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (await input.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  assert.equal(await input.evaluate((element) => element === document.activeElement), true);
  assert.equal(await input.evaluate((element) => element.matches(':focus-visible') && getComputedStyle(element).outlineStyle !== 'none'), true);
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('   ');
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('#party-settings').getByRole('button', { name: 'Speichern', exact: true }).evaluate((element) => element === document.activeElement), true);
  await page.keyboard.press('Enter');
  // Next.js adds an empty route announcer with the same role once the page is hydrated.
  const alert = page.getByRole('alert').and(page.locator(':not(#__next-route-announcer__)'));
  await alert.waitFor();
  assert.match(await alert.innerText(), /nur Leerzeichen reichen nicht/);
  assert.equal(await page.getByLabel('LAN-Name').inputValue(), 'Leetnet');

  await page.getByLabel('LAN-Name').focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('ColdOak LAN');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.getByRole('status').waitFor();
  assert.match(await page.getByRole('status').innerText(), /gespeichert/);
  await page.waitForFunction(() => document.title === 'Einstellungen – ColdOak LAN');
  assert.equal(await page.getByRole('link', { name: 'ColdOak LAN – zur Startseite' }).count(), 1);

  await Promise.all([page.waitForURL('**/account'), openUserMenuEntry(page, 'Mein Konto')]);
  await page.waitForFunction(() => document.title === 'Mein Konto – ColdOak LAN');
  assert.equal(await page.getByRole('link', { name: 'ColdOak LAN – zur Startseite' }).count(), 1);

  await page.goto(origin);
  await page.waitForFunction(() => document.title === 'ColdOak LAN');
  // The home page greets; the party's name stands in the sidebar.
  assert.equal(await page.getByRole('heading', { level: 1, name: 'Willkommen zurück, Admin' }).count(), 1);
  assert.equal((await page.locator('footer').innerText()).trim(), `Leetnet ${version}`);

  const secondBrowser = await launchChromium({ executablePath });
  t.after(() => secondBrowser.close());
  const secondPage = await secondBrowser.newPage();
  await secondPage.goto(origin);
  await secondPage.waitForFunction(() => document.title === 'ColdOak LAN');
  assert.equal(await secondPage.getByRole('link', { name: 'ColdOak LAN – zur Startseite' }).count(), 1);
  assert.match(await secondPage.locator('main').innerText(), /ColdOak LAN bringt alles zusammen/);
  assert.equal((await secondPage.locator('footer').innerText()).trim(), `Leetnet ${version}`);
  assert.equal(await secondPage.getByLabel('Nickname').count(), 1);
});
