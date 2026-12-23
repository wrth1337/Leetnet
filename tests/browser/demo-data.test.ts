import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Admin-Test-123';
const cli = fileURLToPath(new URL('../demo/cli.ts', import.meta.url));

test('the main views open with the demo data', async (t) => {
  const { origin, database, filesDir } = await startInstalledWebApp(t, password);
  await promisify(execFile)(process.execPath, ['--conditions=react-server', '--import', 'tsx', cli], {
    env: { ...process.env, ...database, LEETNET_ADMIN_PASSWORD: password, LEETNET_FILES_DIR: filesDir, LEETNET_FILES_RESERVE_MB: '0' },
  });
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());

  const failures: string[] = [];
  const signIn = async (nickname: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    page.on('pageerror', (error) => failures.push(`${page.url()}: ${error.message}`));
    page.on('console', (message) => { if (message.type() === 'error') failures.push(`${page.url()}: ${message.text()}`); });
    page.on('response', (response) => { if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`); });
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill(password);
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
    return page;
  };
  const navigate = async (page: Page, entry: string) =>
    page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${entry}`) }).first().click();
  const shows = async (page: Page, text: string) => page.getByText(text).filter({ visible: true }).first().waitFor();

  const jule = await signIn('Jule');
  await navigate(jule, 'Startseite');
  await shows(jule, 'Pizzabestellung bis 18 Uhr');
  await navigate(jule, 'Chat');
  await jule.getByRole('link', { name: /^Allgemein/ }).first().click();
  await shows(jule, 'Erinnerung: Pizza nur noch bis 18 Uhr bestellen!');
  await navigate(jule, 'Dateien');
  await jule.getByRole('link', { name: /Patches & Maps/ }).first().click();
  await shows(jule, 'aoe2-scenarios.zip');
  await navigate(jule, 'Turniere');
  await jule.getByRole('link', { name: /Mario Kart 8/ }).first().click();
  await shows(jule, 'Mario Kart 8');

  const admin = await signIn('Admin');
  await admin.getByRole('button', { name: 'Benutzermenü: Admin' }).click();
  await admin.locator('a[href="/screen"]').click();
  await admin.getByRole('list', { name: 'LAN-Zahlen' }).getByText('Teilnehmer').waitFor();
  await admin.waitForLoadState('networkidle');

  assert.deepEqual(failures, []);
});
