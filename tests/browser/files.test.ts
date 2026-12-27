import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { mainNavigation, openFiles } from '../fixtures/navigation';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSession } from '../fixtures/session';

// The file list sits on the content surface like the categories, separated from them by the subtle line.
async function expectDesignSystemSurfaces(page: Page) {
  // No named helpers inside evaluate: tsx would wrap them in a function the browser does not know.
  const colors = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('div'));
    probe.style.color = 'var(--line-subtle)';
    const result = {
      list: getComputedStyle(document.querySelector('.files-content')!).backgroundColor,
      line: [getComputedStyle(document.querySelector('.files-sidebar')!).borderRightColor, getComputedStyle(probe).color],
    };
    probe.remove();
    return result;
  });
  assert.equal(colors.list, 'rgba(0, 0, 0, 0)');
  assert.equal(colors.line[0], colors.line[1]);
}

// Both columns are visible, end inside the window, and the page itself does not scroll.
async function expectFilledWindow(page: Page) {
  assert.ok(await page.getByRole('region', { name: 'Kategorien' }).isVisible());
  assert.ok(await page.getByRole('region', { name: 'Dateiliste' }).isVisible());
  const layout = await page.evaluate(() => ({
    filesBottom: document.querySelector('.files')!.getBoundingClientRect().bottom,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  assert.ok(layout.filesBottom <= layout.innerHeight, `File storage ends at ${layout.filesBottom} px, window ${layout.innerHeight} px`);
  assert.ok(layout.scrollHeight <= layout.innerHeight, `Page scrolls (${layout.scrollHeight} > ${layout.innerHeight})`);
}

test('The file storage is reachable through the navigation and shows its empty frame, in both skins.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Dateien-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, skin)
    VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}', 'catppuccin-mocha'), ('Pixel', 'Paul', 'Pixel', '${hash}', 'cs16')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openSession(page, origin, 'Tina', 'Passwort-Dateien-1');
  const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
  assert.deepEqual(await navigation.getByRole('link').allInnerTexts(), mainNavigation);
  await openFiles(page, origin);

  assert.equal(await navigation.getByRole('link', { name: 'Dateien', exact: true }).getAttribute('aria-current'), 'page');
  assert.equal(await page.title(), 'Dateien – Leetnet');
  assert.equal(await page.getByRole('heading', { level: 1, name: 'Dateien', exact: true }).count(), 1);
  const categories = page.getByRole('region', { name: 'Kategorien' });
  assert.ok(await categories.getByRole('heading', { level: 2, name: 'Kategorien' }).isVisible());
  assert.ok(await categories.getByRole('status').filter({ hasText: 'Für dich ist noch keine Kategorie freigegeben.' }).isVisible());
  assert.ok(await page.getByRole('region', { name: 'Dateiliste' }).getByText('Hier erscheinen die Dateien einer Kategorie.').isVisible());
  await expectFilledWindow(page);
  await expectDesignSystemSurfaces(page);

  // Narrow screens show only the categories, without horizontal scrolling; the entry sits behind the menu button.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`${origin}/`);
  await openSidebar(page);
  await openFiles(page, origin);
  assert.ok(await categories.isVisible());
  assert.equal(await page.getByRole('region', { name: 'Dateiliste' }).count(), 0);
  const narrow = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  assert.ok(narrow[0]! <= narrow[1]!, `File storage scrolls horizontally at 390 px (${narrow[0]} > ${narrow[1]})`);

  // The same layout in the CS 1.6 skin.
  const pixel = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openSession(pixel, origin, 'Pixel', 'Passwort-Dateien-1');
  await openFiles(pixel, origin);
  assert.equal(await pixel.locator('html').getAttribute('data-skin'), 'cs16');
  await expectFilledWindow(pixel);
  await expectDesignSystemSurfaces(pixel);

  // The pixel font needs the larger column title: the files head their columns like the chat does.
  const titleSize = (name: string) => pixel.getByRole('heading', { level: 2, name, exact: true })
    .evaluate((heading) => getComputedStyle(heading).fontSize);
  const categoriesSize = await titleSize('Kategorien');
  await pixel.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
  await pixel.waitForURL(`${origin}/chat/rooms/*`);
  assert.equal(categoriesSize, await titleSize('Chats'));
});

test('Opening a category shows a loading note until its files are there.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await sql("INSERT INTO file_categories (name) VALUES ('Patches'), ('Material')");
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openSession(page, origin, 'Admin', 'Admin-Test-123');

  // Holds back the answer for a category until the hint has been seen.
  let release = () => {};
  let held = Promise.resolve();
  const hold = () => { held = new Promise<void>((resolve) => { release = resolve; }); };
  await page.route('**/files/categories/*', async (route) => {
    if (!route.request().headers()['next-router-prefetch']) await held;
    await route.continue();
  });
  const list = page.getByRole('region', { name: 'Dateiliste' });
  const categories = page.getByRole('region', { name: 'Kategorien' });
  const loading = list.getByRole('status').filter({ hasText: 'Dateien werden geladen …' });
  const heading = (name: string) => list.getByRole('heading', { level: 2, name });

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${origin}/files`);
    await page.waitForLoadState('networkidle');
    assert.equal(await loading.count(), 0);
    hold();
    await (await interactive(categories.getByRole('link', { name: /Material/ }))).press('Enter');
    await loading.waitFor();
    assert.equal(await heading('Patches').count(), 0);
    release();
    await heading('Material').waitFor();
    // The files of the category follow from the server a moment later.
    await loading.waitFor({ state: 'detached' });
  }

  // The same from the category link of a search result.
  await sql(`INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
    SELECT id, 'treiber.zip', gen_random_uuid(), 10, 'application/zip', sha256('a'), 1 FROM file_categories WHERE name = 'Material'`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${origin}/files?q=treiber`);
  // Not until the network is idle: under load that may never be reported.
  const category = await interactive(list.getByRole('cell').getByRole('link', { name: 'Material' }));
  hold();
  await category.press('Enter');
  await loading.waitFor();
  release();
  await heading('Material').waitFor();
  await loading.waitFor({ state: 'detached' });
});

test('A failure to load files is an error with a retry, not a missing permission.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await sql("INSERT INTO file_categories (name) VALUES ('Patches')");
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openSession(page, origin, 'Admin', 'Admin-Test-123');
  // The categories can still be read, the list of their files cannot.
  await sql('ALTER TABLE files RENAME COLUMN uploaded_at TO uploaded_at_unreachable');
  await openFiles(page, origin);
  const list = page.getByRole('region', { name: 'Dateiliste' });
  const failure = list.getByRole('alert').filter({ hasText: 'Die Dateien konnten nicht geladen werden.' });
  await failure.waitFor();
  await page.goto(`${origin}/files/categories/1`);
  await failure.waitFor();
  assert.equal(await list.getByText('keinen Zugriff').count(), 0);

  // The live connection reloads once when it is established; only after that does the button do the reloading.
  await page.waitForLoadState('networkidle');
  await sql('ALTER TABLE files RENAME COLUMN uploaded_at_unreachable TO uploaded_at');
  await (await interactive(list.getByRole('button', { name: 'Erneut versuchen' }))).click();
  await list.getByRole('heading', { level: 2, name: 'Patches' }).waitFor();
});

test('A signed-out visitor opening the file storage ends up at the sign-in.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(`${origin}/files`);
  await page.waitForURL(`${origin}/?login=required&next=%2Ffiles#login`);
  assert.ok(await page.getByLabel('Nickname').isVisible());
  // Signed-out visitors get neither the chat nor the file entry.
  assert.deepEqual(await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link').allInnerTexts(), ['Startseite']);
});

test('A file link leads a signed-out visitor to the sign-in and then back to the status page.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(`${origin}/files/999999`);
  await page.waitForURL(`${origin}/?login=required&next=%2Ffiles%2F999999#login`);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('falsch');
  await page.waitForLoadState('networkidle'); // the form keeps the nickname with its client code
  await Promise.all([page.waitForURL(/login=invalid-credentials/), page.getByLabel('Passwort').press('Enter')]);
  await page.waitForFunction(() => document.querySelector<HTMLInputElement>('#nickname')?.value === 'Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL(`${origin}/files/999999`), page.getByLabel('Passwort').press('Enter')]);

  await page.getByRole('heading', { level: 1, name: 'Datei nicht verfügbar' }).waitFor();
  assert.ok(await page.getByText('Diese Datei gibt es nicht oder du hast keinen Zugriff.').isVisible());
  assert.ok(await page.getByRole('main').getByRole('link', { name: 'Zur Startseite' }).isVisible());
  assert.match(await page.title(), /^Nicht gefunden/);
});
