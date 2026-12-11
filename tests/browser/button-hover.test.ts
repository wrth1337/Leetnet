import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { skins } from '../../src/domain/skins';
import { interactive, openAdminArea } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

// What would show as a frame around the button.
const frameOf = (button: Locator) => button.evaluate((element) => {
  const style = getComputedStyle(element);
  return { border: style.borderColor, width: style.borderWidth, shadow: style.boxShadow, outline: style.outlineStyle };
});

// The average brightness (0–255) of what the button shows on screen; the browser decodes the picture.
async function brightnessOf(page: Page, button: Locator) {
  const picture = await button.screenshot({ animations: 'disabled' });
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let sum = 0;
    for (let at = 0; at < data.length; at += 4) sum += 0.2126 * data[at]! + 0.7152 * data[at + 1]! + 0.0722 * data[at + 2]!;
    return sum / (data.length / 4);
  }, picture.toString('base64'));
}

async function assertLightsUp(page: Page, button: Locator, name: string) {
  for (const { id } of skins) {
    await page.evaluate((skin) => { document.documentElement.dataset.skin = skin; }, id);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    const resting = { brightness: await brightnessOf(page, button), frame: await frameOf(button) };
    await button.hover();
    const hovered = { brightness: await brightnessOf(page, button), frame: await frameOf(button) };
    assert.ok(hovered.brightness - resting.brightness > 8,
      `${name} in ${id} does not light up: ${resting.brightness.toFixed(1)} → ${hovered.brightness.toFixed(1)}`);
    assert.deepEqual(hovered.frame, resting.frame, `${name} in ${id} changes its frame`);
  }
}

test('Primäre Knöpfe leuchten beim Überfahren in jedem Skin auf und bekommen keinen zusätzlichen Rahmen.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO announcements (author_id, title, body)
    SELECT initial_admin_id, 'Pizza bis 19 Uhr bestellen', 'In der Küche.' FROM installation`);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  // tsx keeps function names with a helper that the browser does not know.
  await context.addInitScript('globalThis.__name = (value) => value;');
  const page = await context.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  await Promise.all([page.waitForURL(`${origin}/`), page.getByRole('link', { name: 'Startseite', exact: true }).click()]);
  await Promise.all([
    page.waitForURL('**/announcements/*'),
    page.getByRole('region', { name: 'Ankündigungen' }).getByRole('link', { name: 'Pizza bis 19 Uhr bestellen' }).click(),
  ]);
  await page.waitForLoadState('networkidle');
  await assertLightsUp(page, await interactive(page.getByRole('button', { name: 'Kommentieren' })), '„Kommentieren“');

  await openAdminArea(page);
  await Promise.all([
    page.waitForURL('**/admin/participants'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer', exact: true }).click(),
  ]);
  await page.waitForLoadState('networkidle');
  await assertLightsUp(page, await interactive(page.getByRole('button', { name: 'Teilnehmer anlegen' })), '„Teilnehmer anlegen“');
});
