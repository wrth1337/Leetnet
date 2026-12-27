import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium, type TestBrowser } from '../fixtures/browser';
import { isolatedInstallation } from '../fixtures/installation';
import { openAdminArea } from '../fixtures/user-menu';

test('The prepared Compose image delivers sign-in and skin without external browser requests.', async (t) => {
  const installation = isolatedInstallation(t, { isolatedNetwork: true });
  await installation.build();
  let origin = await installation.startWeb();
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const externalRequests: string[] = [];
  const assets: { url: string; status: number }[] = [];

  async function freshPage(browser: TestBrowser, appOrigin: string): Promise<Page> {
    const context = await browser.newContext();
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (new URL(url).origin !== appOrigin) {
        externalRequests.push(url);
        await route.abort();
      } else {
        await route.continue();
      }
    });
    const page = await context.newPage();
    page.on('response', (response) => {
      if (/\.(css|ttf|woff2)(?:\?|$)/.test(response.url())) {
        assets.push({ url: response.url(), status: response.status() });
      }
    });
    return page;
  }

  const firstBrowser = await launchChromium({ executablePath });
  t.after(() => firstBrowser.close());
  const firstPage = await freshPage(firstBrowser, origin);
  await firstPage.goto(origin, { waitUntil: 'networkidle' });
  await firstPage.getByLabel('Nickname').fill('Admin');
  await firstPage.getByLabel('Passwort').fill('Startpasswort-123');
  await Promise.all([firstPage.waitForURL('**/account'), firstPage.getByLabel('Passwort').press('Enter')]);
  assert.match(await firstPage.locator('main').innerText(), /Teilnehmer/);
  await Promise.all([firstPage.waitForURL('**/admin/settings'), openAdminArea(firstPage)]);
  await firstPage.getByLabel('LAN-Name').fill('ColdOak LAN');
  await firstPage.locator('#party-settings').getByRole('button', { name: 'Speichern', exact: true }).press('Enter');
  await firstPage.getByRole('status').waitFor();

  await firstBrowser.close();
  await installation.compose(['down', '--remove-orphans']);
  origin = await installation.startWeb();

  assets.length = 0;
  const secondBrowser = await launchChromium({ executablePath });
  t.after(() => secondBrowser.close());
  const secondPage = await freshPage(secondBrowser, origin);
  await secondPage.goto(origin, { waitUntil: 'networkidle' });
  await secondPage.waitForFunction(() => document.title === 'ColdOak LAN');
  await secondPage.evaluate(() => document.fonts.ready);
  assert.equal(await secondPage.getByRole('link', { name: 'ColdOak LAN – zur Startseite' }).count(), 1);
  assert.equal(await secondPage.locator('body').evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(17, 17, 27)');
  assert.equal(await secondPage.evaluate(() => document.fonts.check('18px Inter')), true);
  assert.ok(assets.some((asset) => asset.url.includes('/_next/static/') && asset.url.includes('.css') && asset.status === 200));
  assert.ok(assets.some((asset) => asset.url.includes('/fonts/Inter-latin.woff2') && asset.status === 200));
  assert.ok(assets.every((asset) => asset.status === 200));
  assert.deepEqual(externalRequests, []);

  await secondPage.getByLabel('Nickname').fill('Admin');
  await secondPage.getByLabel('Passwort').fill('Startpasswort-123');
  await Promise.all([secondPage.waitForURL('**/account'), secondPage.getByLabel('Passwort').press('Enter')]);
  assert.match(await secondPage.locator('main').innerText(), /Teilnehmer/);
  assert.deepEqual(externalRequests, []);
});
