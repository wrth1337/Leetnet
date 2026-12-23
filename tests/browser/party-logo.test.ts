import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openAdminArea } from '../fixtures/user-menu';
import { solidPng } from '../fixtures/images';

test('An admin uploads, replaces and removes the logo, and it shows in the sidebar and the tab.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);

  const mark = page.locator('.app-sidebar .brand-mark');
  const tabIcon = () => page.locator('head link[rel~="icon"]').first().getAttribute('href');
  assert.equal(await mark.innerText(), 'L');
  assert.equal(await mark.locator('img').count(), 0);
  assert.equal(await tabIcon(), '/logo?v=0');
  assert.equal(await page.getByRole('button', { name: 'Logo entfernen' }).count(), 0);

  const choose = (name: string, bytes: Buffer, type = 'image/png') =>
    page.locator('input[type=file]').setInputFiles({ name, mimeType: type, buffer: bytes });

  // A file that is not a raster image is refused and nothing changes.
  await choose('logo.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/png');
  await Promise.all([page.waitForURL('**/admin/settings?logo=invalid*'), page.getByRole('button', { name: 'Logo hochladen' }).click()]);
  assert.match(await page.getByRole('alert').and(page.locator(':not(#__next-route-announcer__)')).innerText(), /PNG, JPEG oder WebP/);
  assert.equal(await mark.locator('img').count(), 0);

  await choose('logo.png', solidPng(200, 30, 30));
  await Promise.all([page.waitForURL('**/admin/settings?logo=saved*'), page.getByRole('button', { name: 'Logo hochladen' }).click()]);
  await page.getByRole('status').waitFor();
  assert.match(await page.getByRole('status').innerText(), /Logo wurde gespeichert/);
  assert.equal(await mark.locator('img').getAttribute('src'), '/logo?v=1');
  assert.equal(await tabIcon(), '/logo?v=1');
  // Cropped to a square although the file is twice as wide as high.
  const box = await mark.locator('img').boundingBox();
  assert.ok(box && Math.abs(box.width - box.height) < 1);
  assert.equal(await mark.locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth), 40);
  assert.equal(await page.getByRole('img', { name: 'Aktuelles Logo' }).count(), 1);

  await choose('other.png', solidPng(20, 30, 200, 30, 30));
  await Promise.all([page.waitForURL('**/admin/settings?logo=saved*'), page.getByRole('button', { name: 'Logo ersetzen' }).click()]);
  assert.equal(await mark.locator('img').getAttribute('src'), '/logo?v=2');
  assert.equal(await mark.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth), 30);

  await Promise.all([page.waitForURL('**/admin/settings?logo=removed*'), page.getByRole('button', { name: 'Logo entfernen' }).click()]);
  assert.match(await page.getByRole('status').innerText(), /Logo wurde entfernt/);
  assert.equal(await mark.innerText(), 'L');
  assert.equal(await mark.locator('img').count(), 0);
  assert.equal(await tabIcon(), '/logo?v=0');
});
