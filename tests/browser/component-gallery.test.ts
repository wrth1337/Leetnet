import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { assertSameLook } from '../fixtures/screenshots';
import { interactive, openAdminArea } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSession } from '../fixtures/session';

const sections = [{ label: 'Catppuccin Mocha', skin: 'catppuccin-mocha' }, { label: 'CS 1.6', skin: 'cs16' }, { label: 'MMO', skin: 'mmo' }, { label: 'RTS', skin: 'rts' }];

async function signInAsAdmin(page: Page, origin: string) {
  await openSession(page, origin, 'Admin', 'Admin-Test-123');
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
}

async function launch(t: { after: (fn: () => unknown) => void }) {
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  return browser;
}

test('Without the flag there is no component gallery: no menu entry and status 404.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123', { env: { LEETNET_COMPONENT_GALLERY: '' } });
  const page = await (await launch(t)).newPage();
  await signInAsAdmin(page, origin);
  const navigation = page.getByRole('navigation', { name: 'Verwaltung' });
  assert.equal(await navigation.getByRole('link', { name: 'Komponenten' }).count(), 0);
  const response = await page.goto(`${origin}/admin/components`);
  assert.equal(response!.status(), 404);
});

test('The gallery is reachable through the administration, shows all skins with enough contrast, looks unchanged and works by keyboard.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123', { env: { LEETNET_COMPONENT_GALLERY: '1' } });
  // Only an admin may open it.
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    SELECT 'Tina', 'Tina', 'Teilnehmer', password_hash FROM accounts WHERE nickname = 'Admin'`);
  const browser = await launch(t);
  const guest = await browser.newPage();
  await openSession(guest, origin, 'Tina', 'Admin-Test-123');
  assert.equal((await guest.goto(`${origin}/admin/components`))!.status(), 403);
  await guest.close();

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  // tsx keeps function names with a helper that the browser does not know.
  await context.addInitScript('globalThis.__name = (value) => value;');
  const page = await context.newPage();
  await signInAsAdmin(page, origin);
  await Promise.all([
    page.waitForURL('**/admin/components'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Komponenten' }).press('Enter'),
  ]);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);

  for (const { label, skin } of sections) {
    const section = page.getByRole('region', { name: label });
    assert.equal(await section.getAttribute('data-skin'), skin);
    await expectReadableText(section, label);
  }

  // Pictures first: nothing is focused or open, the loading placeholders have appeared and the images are there,
  // including the broken one whose note replaces it.
  await page.waitForFunction(() => [...document.querySelectorAll('.skeleton')]
    .every((element) => element.getAnimations().every((animation) => animation.playState === 'finished'))
    && [...document.images].every((image) => image.complete && image.naturalWidth > 0));
  for (const { label, skin } of sections) {
    await assertSameLook(browser, page.getByRole('region', { name: label }), `gallery-${skin}`);
  }

  // A projected page that was cut off for a moment shows its text again once it fits, although the note takes room.
  const body = page.locator('.gallery-screen .screen-document').first();
  const cut = body.locator('xpath=following-sibling::p');
  await body.evaluate((element) => { element.style.flex = 'none'; element.style.height = '4px'; });
  await cut.waitFor();
  await body.evaluate((element) => { element.removeAttribute('style'); });
  await cut.waitFor({ state: 'hidden' });

  for (const { label } of sections) await operateWithKeyboard(page, page.getByRole('region', { name: label }));
});

// WCAG contrast of every visible text against what is painted behind it; disabled controls are exempt.
async function expectReadableText(section: Locator, label: string) {
  const weak = await section.evaluate((root) => {
    type Color = [number, number, number, number];
    const parse = (value: string): Color => {
      const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/g) ?? []).map(Number);
      return [r, g, b, a];
    };
    const over = (top: Color, below: Color): Color =>
      [0, 1, 2].map((index) => top[index]! * top[3] + below[index]! * (1 - top[3])).concat(1) as Color;
    const backgroundOf = (element: Element): Color => {
      const layers: Color[] = [];
      for (let node: Element | null = element; node; node = node.parentElement) {
        const color = parse(getComputedStyle(node).backgroundColor);
        if (color[3] > 0) layers.push(color);
        if (color[3] === 1) break;
      }
      return layers.reduceRight((below, top) => over(top, below), [255, 255, 255, 1] as Color);
    };
    const luminance = ([r, g, b]: Color) => {
      const [x, y, z] = [r, g, b].map((channel) => {
        const share = channel / 255;
        return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!;
    };
    const failures: string[] = [];
    let checked = 0;
    for (const element of root.querySelectorAll('*')) {
      const text = [...element.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent!.trim()).join('');
      if (!text || element.closest(':disabled, .visually-hidden, [hidden]') || !element.getClientRects().length) continue;
      checked += 1;
      const background = backgroundOf(element);
      const [light, dark] = [luminance(over(parse(getComputedStyle(element).color), background)), luminance(background)].sort((a, b) => b - a);
      const ratio = (light! + 0.05) / (dark! + 0.05);
      if (ratio < 4.5) failures.push(`„${text}“ ${ratio.toFixed(2)}`);
    }
    return { failures, checked };
  });
  assert.ok(weak.checked > 50, `${label}: only ${weak.checked} texts checked`);
  assert.deepEqual(weak.failures, [], `${label}: contrast below 4.5:1`);
}

async function operateWithKeyboard(page: Page, section: Locator) {
  const select = await interactive(section.getByRole('combobox', { name: 'Zugriff' }));
  await select.press('ArrowDown');
  await select.press('ArrowDown');
  await select.press('Enter');
  assert.equal(await select.innerText(), 'Schreiben');

  const toggle = section.getByRole('switch', { name: 'Benachrichtigungen' });
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  await toggle.press('Space');
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');

  const tab = section.getByRole('tab', { name: 'Übersicht' });
  await tab.press('ArrowRight');
  const second = section.getByRole('tab', { name: 'Gruppen' });
  assert.equal(await second.getAttribute('aria-selected'), 'true');
  assert.equal(await second.evaluate((element) => element === document.activeElement), true);
  assert.ok(await section.getByText('Mitglieder und Freigaben.').isVisible());

  const opener = section.getByRole('button', { name: 'Dialog öffnen' });
  await opener.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Wirklich fortfahren?' });
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await opener.evaluate((element) => element === document.activeElement), true);

  // Both skin sections share the one toast region of the app.
  const shown = page.getByRole('region', { name: 'Hinweise' }).getByText('Gespeichert.');
  const before = await shown.count();
  await section.getByRole('button', { name: 'Toast zeigen' }).press('Enter');
  await shown.nth(before).waitFor();

  const menu = section.getByRole('button', { name: 'Aktionen: Allgemein' });
  await menu.press('Enter');
  assert.ok(await section.getByRole('button', { name: 'Umbenennen' }).isVisible());
  await page.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
}
