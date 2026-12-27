import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Locator, Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { solidPng } from '../fixtures/images';
import { interactive } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Admin-Test-123';
const cli = fileURLToPath(new URL('../demo/cli.ts', import.meta.url));

async function signIn(page: Page, origin: string, nickname: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

// Only a full load applies the policy to the markup of the server, so every view is loaded again.
async function reloaded(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.reload();
  await page.waitForLoadState('networkidle');
}

// Opens every entry of a navigation by clicking it.
async function visitEntries(page: Page, navigation: () => Locator) {
  const addresses = await navigation().getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('href')!));
  assert.ok(addresses.length > 3, addresses.join());
  for (const address of addresses) {
    await navigation().locator(`a[href="${address}"]`).first().click();
    // The click navigates in the browser: the address has to change before the reload.
    await page.waitForURL((url) => url.pathname === address || url.pathname.startsWith(`${address}/`));
    await reloaded(page);
  }
}

test('The Content-Security-Policy blocks nothing on the main views, and an injected script does not run.', async (t) => {
  const { origin, database, filesDir } = await startInstalledWebApp(t, password, { env: { LEETNET_COMPONENT_GALLERY: '1' } });
  await promisify(execFile)(process.execPath, ['--conditions=react-server', '--import', 'tsx', cli], {
    env: { ...process.env, ...database, LEETNET_ADMIN_PASSWORD: password, LEETNET_FILES_DIR: filesDir, LEETNET_FILES_RESERVE_MB: '0' },
  });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const open = async () => (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();

  const jule = await open();
  await jule.goto(origin);
  await reloaded(jule);
  await signIn(jule, origin, 'Jule');
  // The dot on the favicon (something new in the bell) is drawn in the browser and set as a data: address.
  await jule.waitForFunction(() => document.querySelector<HTMLLinkElement>('link[rel~="icon"]')!.href.startsWith('data:image/png'));
  const main = () => jule.getByRole('navigation', { name: 'Hauptnavigation' });
  await visitEntries(jule, main);

  // Tournament tree and poll results, the two places that position something from data.
  await main().getByRole('link', { name: /^Turniere/ }).click();
  await jule.getByRole('link', { name: /Mario Kart 8/ }).first().click();
  await jule.waitForURL(/\/tournaments\/\d+/);
  await jule.getByRole('link', { name: 'Turnierbaum' }).or(jule.getByRole('tab', { name: 'Turnierbaum' })).first().click();
  await reloaded(jule);
  const rounds = jule.locator('.bracket-round');
  await rounds.first().waitFor();
  const columns = await rounds.evaluateAll((sections) => sections.map((section) => section.getBoundingClientRect().left));
  assert.ok(columns.length > 1 && new Set(columns).size === columns.length, columns.join());

  await main().getByRole('link', { name: /^Ankündigungen/ }).click();
  await jule.getByRole('link', { name: /Mitbringen nicht vergessen/ }).first().click();
  await jule.waitForURL(/\/announcements\/\d+/);
  await reloaded(jule);
  const bar = jule.locator('.result-bar').filter({ hasText: 'Snacks' });
  const [track, fill] = await Promise.all(['.result-bar-track', '.result-bar-fill']
    .map(async (part) => (await bar.locator(part).boundingBox())!.width));
  const percent = Number((await bar.locator('.result-bar-value').innerText()).match(/(\d+) %/)![1]);
  assert.ok(percent > 0 && percent < 100 && Math.abs(fill! / track! * 100 - percent) < 2, `${fill} of ${track}, ${percent} %`);

  // The live connection: a message appears in the chat.
  await main().getByRole('link', { name: /^Chat/ }).click();
  await jule.getByRole('link', { name: /^Allgemein/ }).first().click();
  await jule.waitForURL(/\/chat\/rooms\/\d+/);
  const composer = jule.getByRole('textbox', { name: /Nachricht/ });
  await composer.fill('CSP-Probe');
  await composer.press('Enter');
  await jule.getByRole('log').getByText('CSP-Probe').waitFor();

  await main().getByRole('link', { name: /^Dateien/ }).click();
  await jule.getByRole('link', { name: /Patches & Maps/ }).first().click();
  const [download] = await Promise.all([
    jule.waitForEvent('download'),
    jule.getByRole('link', { name: /aoe2-scenarios\.zip/ }).first().click(),
  ]);
  assert.equal(await download.failure(), null);

  const admin = await open();
  await signIn(admin, origin, 'Admin');
  await admin.getByRole('link', { name: 'Verwaltung' }).first().click();
  const administration = () => admin.getByRole('navigation', { name: 'Verwaltung' });
  await visitEntries(admin, administration);
  await administration().getByRole('link', { name: 'Seiten' }).click();
  await admin.getByRole('link', { name: 'Seite verfassen' }).first().click();
  await admin.waitForURL(/\/pages\/new$/);
  await admin.getByLabel('Titel').fill('CSP-Bild');
  const chooser = admin.waitForEvent('filechooser');
  await (await interactive(admin.getByRole('button', { name: 'Bild', exact: true }))).click();
  await (await chooser).setFiles({ name: 'halle.png', mimeType: 'image/png', buffer: solidPng(200, 40, 40) });
  const dialog = admin.getByRole('dialog', { name: 'Bild einfügen' });
  await dialog.getByLabel('Alternativtext').fill('Halle');
  await dialog.getByLabel('Alternativtext').press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  await admin.getByRole('button', { name: 'Speichern' }).click();
  await admin.getByText('Die Seite ist gespeichert.').waitFor();
  await reloaded(admin);

  // The CSV with the access data comes from a blob in the browser.
  await administration().getByRole('link', { name: 'Teilnehmer' }).click();
  await admin.getByRole('link', { name: 'Importieren' }).click();
  await admin.waitForURL(/\/participants\/import$/);
  await admin.getByLabel('CSV-Text').fill('Vorname;Nachname;Platz\nNina;Neumann;C1\n');
  await admin.getByRole('button', { name: 'Vorschau' }).click();
  await admin.getByRole('button', { name: 'Anlegen' }).click();
  const [credentials] = await Promise.all([
    admin.waitForEvent('download'),
    admin.getByRole('button', { name: 'Als CSV speichern' }).click(),
  ]);
  assert.equal(await credentials.failure(), null);

  // Status pages and the projector view.
  await jule.goto(`${origin}/gibt-es-nicht`);
  await reloaded(jule);
  await jule.goto(`${origin}/admin/participants`);
  await reloaded(jule);
  await admin.goto(`${origin}/screen`);
  await admin.getByRole('list', { name: 'LAN-Zahlen' }).getByText('Teilnehmer').waitFor();

  // Counter-check: what the server did not mark does not run, and the guard of launchChromium reports it.
  const guarded = await launchChromium();
  // Closed below, but also when a step before fails.
  t.after(() => guarded.close().catch(() => undefined));
  const probe = await guarded.newPage();
  await probe.goto(origin);
  await probe.evaluate(() => {
    const script = document.createElement('div');
    script.innerHTML = '<img src="/gibt-es-nicht.png" onerror="window.injected = true">';
    document.body.append(script);
  });
  await probe.waitForLoadState('networkidle');
  assert.equal(await probe.evaluate(() => (window as { injected?: boolean }).injected), undefined);
  await assert.rejects(guarded.close(), /Blocked by the Content-Security-Policy[\s\S]*script/);
});
