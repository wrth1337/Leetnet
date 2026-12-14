import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Page, Route } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { mainNavigation } from '../fixtures/navigation';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

async function openFiles(page: Page, origin: string) {
  const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await Promise.all([page.waitForURL(`${origin}/files`), navigation.getByRole('link', { name: 'Dateien', exact: true }).click()]);
}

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
  await signIn(page, origin, 'Tina', 'Passwort-Dateien-1');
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
  await signIn(pixel, origin, 'Pixel', 'Passwort-Dateien-1');
  await openFiles(pixel, origin);
  assert.equal(await pixel.locator('html').getAttribute('data-skin'), 'cs16');
  await expectFilledWindow(pixel);
  await expectDesignSystemSurfaces(pixel);

  // The pixel font needs the larger column title: the files head their columns like the chat does.
  const titleSize = (name: string) => pixel.getByRole('heading', { level: 2, name, exact: true })
    .evaluate((heading) => getComputedStyle(heading).fontSize);
  const categoriesSize = await titleSize('Kategorien');
  await pixel.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
  await pixel.waitForURL(`${origin}/chat`);
  assert.equal(categoriesSize, await titleSize('Chats'));
});

test('Opening a category shows a loading note until its files are there.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await sql("INSERT INTO file_categories (name) VALUES ('Patches'), ('Material')");
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Admin', 'Admin-Test-123');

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
  await page.waitForLoadState('networkidle');
  hold();
  await list.getByRole('cell').getByRole('link', { name: 'Material' }).press('Enter');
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
  await signIn(page, origin, 'Admin', 'Admin-Test-123');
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

// A 1x1 PNG; the trailing bytes tell two uploads apart.
const picture = (suffix: string) => Buffer.concat([
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'),
  Buffer.from(suffix),
]);

test('Images uploaded by button and by drag and drop appear live and can be downloaded.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Dateien-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
      VALUES ('Olga', 'Olga', 'Ost', '${hash}'), ('Tina', 'Tina', 'Teil', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Olga' AND g.name = 'Orga';
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Tina';
    INSERT INTO file_categories (name) VALUES ('Patches');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, g.id, 'upload' FROM file_categories c, groups g WHERE g.name = 'Orga';
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, i.participant_group_id, 'download' FROM file_categories c, installation i;
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    const page = await context.newPage();
    await signIn(page, origin, nickname, 'Passwort-Dateien-1');
    await openFiles(page, origin);
    // /files already shows this category: wait for its address, which renders the column anew.
    await Promise.all([
      page.waitForURL('**/files/categories/*'),
      page.getByRole('region', { name: 'Kategorien' }).getByRole('link', { name: /Patches/ }).click(),
    ]);
    await page.getByRole('heading', { level: 2, name: 'Patches' }).waitFor();
    return page;
  };

  const tina = await open('Tina');
  const list = tina.getByRole('region', { name: 'Dateiliste' });
  assert.ok(await list.getByText('Nur herunterladen').isVisible());
  assert.equal(await list.getByRole('button', { name: 'Hochladen' }).count(), 0);

  const olga = await open('Olga');
  const olgaList = olga.getByRole('region', { name: 'Dateiliste' });
  await olgaList.getByText('Noch keine Dateien. Zieh Dateien hierher oder wähle „Hochladen“.').waitFor();
  const chooser = olga.waitForEvent('filechooser');
  await (await interactive(olgaList.getByRole('button', { name: 'Hochladen' }).first())).press('Enter');
  await (await chooser).setFiles({ name: 'knopf.png', mimeType: 'image/png', buffer: picture('knopf') });
  const panel = olga.getByRole('region', { name: 'Uploads' });
  await panel.getByText('Uploads (1 von 1 fertig)').waitFor();

  const dragged = 'Übersicht Süd & Ärger (1) €.png';
  const dataTransfer = await olga.evaluateHandle(({ bytes, name }) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], name, { type: 'image/png' }));
    return transfer;
  }, { bytes: [...picture('gezogen')], name: dragged });
  const target = olgaList.locator('.files-drop-area');
  await target.dispatchEvent('dragover', { dataTransfer });
  await olgaList.getByText('Zum Hochladen in „Patches“ loslassen').waitFor();
  await target.dispatchEvent('drop', { dataTransfer });
  await panel.getByText('Uploads (2 von 2 fertig)').waitFor();
  await olgaList.getByRole('rowheader', { name: dragged }).waitFor();

  // The second window shows both without reloading.
  await list.getByRole('rowheader', { name: 'knopf.png' }).waitFor();
  await list.getByRole('rowheader', { name: dragged }).waitFor();
  await list.getByText(/^2 Dateien · /).waitFor();

  const menu = list.getByRole('button', { name: 'Aktionen: knopf.png' });
  // The download stands in the row; the menu button shows with the pointer or the focus on its row.
  const opacity = () => menu.evaluate((element) => getComputedStyle(element).opacity);
  await tina.mouse.move(0, 0);
  assert.equal(await opacity(), '0');
  await list.getByRole('rowheader', { name: 'knopf.png' }).hover();
  assert.equal(await opacity(), '1');
  await tina.mouse.move(0, 0);
  await menu.focus();
  assert.equal(await opacity(), '1');
  const [download] = await Promise.all([
    tina.waitForEvent('download'),
    list.getByRole('link', { name: 'Herunterladen: knopf.png' }).press('Enter'),
  ]);
  assert.equal(download.suggestedFilename(), 'knopf.png');
  assert.deepEqual(await readFile(await download.path()), picture('knopf'));

  // Umlauts and special characters reach the browser's file name unchanged.
  const [named] = await Promise.all([
    tina.waitForEvent('download'),
    list.getByRole('link', { name: `Herunterladen: ${dragged}` }).press('Enter'),
  ]);
  assert.equal(named.suggestedFilename(), dragged);

  await menu.press('Enter');
  await list.getByRole('button', { name: 'Link kopieren' }).press('Enter');
  await tina.getByText('Link kopiert').waitFor();
  const link = await tina.evaluate(() => navigator.clipboard.readText());
  assert.match(link, new RegExp(`^${origin}/files/\\d+$`));

  await panel.getByRole('button', { name: 'Erledigte ausblenden' }).press('Enter');
  assert.equal(await panel.count(), 0);
});

test('An interrupted upload resumes, also after reloading with the same file.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123', { env: { LEETNET_UPLOAD_CHUNK_MB: '1' } });
  const hash = await hashPassword('Passwort-Dateien-1');
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Olga', 'Olga', 'Ost', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Olga' AND g.name = 'Orga';
    INSERT INTO file_categories (name) VALUES ('Patches');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, g.id, 'upload' FROM file_categories c, groups g WHERE g.name = 'Orga';
  `);
  // Files on disk keep their modification time when they are chosen again, as a real file would.
  const directory = await mkdtemp(join(tmpdir(), 'leetnet-upload-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const megabyte = 1024 * 1024;
  const files = { eins: randomBytes(3 * megabyte + 1), zwei: randomBytes(2 * megabyte + 9), anders: randomBytes(2 * megabyte + 9) };
  for (const [name, content] of Object.entries(files)) await writeFile(join(directory, `${name}.bin`), content);
  const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Olga', 'Passwort-Dateien-1');
  await openFiles(page, origin);
  const list = page.getByRole('region', { name: 'Dateiliste' });
  const panel = page.getByRole('region', { name: 'Uploads' });
  // The connection breaks after the first chunk.
  const breakAfterFirstChunk = (route: Route) => route.request().method() === 'PATCH' && route.request().headers()['upload-offset'] !== '0'
    ? route.abort('connectionreset')
    : route.continue();
  const upload = async (name: string) => {
    const chooser = page.waitForEvent('filechooser');
    await (await interactive(list.getByRole('button', { name: 'Hochladen' }).first())).press('Enter');
    await (await chooser).setFiles(join(directory, name));
  };

  await page.route('**/files/uploads/*', breakAfterFirstChunk);
  await upload('eins.bin');
  await panel.getByText('Unterbrochen').waitFor();
  await page.unroute('**/files/uploads/*');
  await panel.getByRole('button', { name: 'Upload von eins.bin fortsetzen' }).press('Enter');
  await panel.getByText('Uploads (1 von 1 fertig)').waitFor();
  await list.getByRole('rowheader', { name: 'eins.bin' }).waitFor();
  assert.equal(await sql("SELECT encode(sha256, 'hex') FROM files WHERE name = 'eins.bin'"), sha256(files.eins));

  await page.route('**/files/uploads/*', breakAfterFirstChunk);
  await upload('zwei.bin');
  await panel.getByText('Unterbrochen').waitFor();
  await page.unroute('**/files/uploads/*');
  await page.reload();
  const row = panel.getByRole('listitem').filter({ hasText: 'zwei.bin' });
  await row.getByText(/^Datei erneut wählen, um fortzusetzen · 1,0 MB von 2,1 MB$/).waitFor();

  const choose = async (name: string) => {
    const chooser = page.waitForEvent('filechooser');
    await row.getByRole('button', { name: 'Datei für zwei.bin wählen' }).press('Enter');
    await (await chooser).setFiles(join(directory, name));
  };
  // Another file of the same size does not continue it.
  await choose('anders.bin');
  await row.getByRole('alert').filter({ hasText: 'Das ist nicht dieselbe Datei wie „zwei.bin“.' }).waitFor();
  await choose('zwei.bin');
  await panel.getByText('Uploads (1 von 1 fertig)').waitFor();
  await list.getByRole('rowheader', { name: 'zwei.bin' }).waitFor();
  assert.equal(await sql("SELECT encode(sha256, 'hex') FROM files WHERE name = 'zwei.bin'"), sha256(files.zwei));
  assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '0');
});

test('A file is searched, renamed and deleted by keyboard; the admin moves one.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Dateien-1');
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Olga', 'Olga', 'Ost', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Olga' AND g.name = 'Orga';
    INSERT INTO file_categories (name) VALUES ('Patches'), ('Material');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, g.id, 'upload' FROM file_categories c, groups g WHERE g.name = 'Orga' AND c.name = 'Patches';
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, g.id, 'download' FROM file_categories c, groups g WHERE g.name = 'Orga' AND c.name = 'Material';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Olga', 'Passwort-Dateien-1');
  await openFiles(page, origin);
  const list = page.getByRole('region', { name: 'Dateiliste' });
  const rowNames = () => list.getByRole('rowheader').allInnerTexts();
  // The list is loaded from the server after every sort and search, so the rows follow a moment later.
  const rowsAre = async (expected: string[]) => {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      if (JSON.stringify(await rowNames()) === JSON.stringify(expected)) return;
      await page.waitForTimeout(100);
    }
    assert.deepEqual(await rowNames(), expected);
  };
  const chooser = page.waitForEvent('filechooser');
  await (await interactive(list.getByRole('button', { name: 'Hochladen' }).first())).press('Enter');
  await (await chooser).setFiles([
    { name: 'Karte.png', mimeType: 'image/png', buffer: picture('karte') },
    { name: 'server-patch.zip', mimeType: 'application/zip', buffer: Buffer.alloc(2000) },
    { name: 'anleitung.txt', mimeType: 'text/plain', buffer: Buffer.alloc(10) },
  ]);
  await page.getByRole('region', { name: 'Uploads' }).getByText('Uploads (3 von 3 fertig)').waitFor();
  await list.getByRole('rowheader', { name: 'anleitung.txt' }).waitFor();

  // Images show a preview that loads, other files an icon.
  const preview = list.getByRole('row', { name: /Karte\.png/ }).locator('img');
  await preview.evaluate((image: HTMLImageElement) => image.decode());
  assert.equal(await list.locator('tbody img').count(), 1);

  // Sorting by the column heads; a second press turns the order around.
  const byName = list.getByRole('button', { name: 'Name' });
  await byName.press('Enter');
  await rowsAre(['anleitung.txt', 'Karte.png', 'server-patch.zip']);
  assert.equal(await list.getByRole('columnheader', { name: 'Name' }).getAttribute('aria-sort'), 'ascending');
  await byName.press('Enter');
  await rowsAre(['server-patch.zip', 'Karte.png', 'anleitung.txt']);

  // The search covers all visible categories and lives in the address.
  const search = page.getByRole('searchbox', { name: 'Dateien durchsuchen' });
  await search.press('Control+a');
  await search.pressSequentially('PATCH');
  await list.getByRole('heading', { level: 2, name: 'Suchergebnisse für „PATCH“' }).waitFor();
  await rowsAre(['server-patch.zip']);
  assert.equal(new URL(page.url()).searchParams.get('q'), 'PATCH');
  // No category counts as open while results of all of them are shown.
  assert.equal(await page.getByRole('region', { name: 'Kategorien' }).locator('[aria-current]').count(), 0);
  assert.ok(await list.getByRole('cell').getByRole('link', { name: 'Patches' }).isVisible());
  await page.reload();
  await list.getByRole('heading', { level: 2, name: 'Suchergebnisse für „PATCH“' }).waitFor();
  assert.equal(await search.inputValue(), 'PATCH');

  // Rename and delete, with the keyboard only.
  const act = async (name: string, action: string) => {
    await (await interactive(list.getByRole('button', { name: `Aktionen: ${name}` }))).press('Enter');
    await list.getByRole('button', { name: action }).press('Enter');
  };
  await act('server-patch.zip', 'Umbenennen');
  const rename = page.getByRole('dialog', { name: 'Datei umbenennen' });
  await rename.getByLabel('Neuer Name').fill('patch-2.zip');
  await rename.getByLabel('Neuer Name').press('Enter');
  await rename.getByText('Die Datei wurde umbenannt.').waitFor();
  await page.keyboard.press('Escape');
  await list.getByRole('rowheader', { name: 'patch-2.zip' }).waitFor();

  await act('patch-2.zip', 'Löschen');
  const remove = page.getByRole('dialog', { name: 'Datei „patch-2.zip“ löschen' });
  await remove.getByText('(2,0 KB)').waitFor();
  assert.ok(await remove.getByRole('button', { name: 'Endgültig löschen' }).isVisible());
  // The safe choice has the focus.
  assert.ok(await remove.getByRole('button', { name: 'Abbrechen' }).evaluate((button) => button === document.activeElement));
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await remove.getByText('Die Datei wurde gelöscht.').waitFor();
  await page.keyboard.press('Escape');
  await list.getByText('Keine Dateien zu „PATCH“ gefunden.').waitFor();
  assert.equal(await sql("SELECT count(*) FROM files WHERE name LIKE 'patch%'"), '0');

  // Escape empties the field and shows the category again. Uploaders cannot move files.
  await search.press('Escape');
  await list.getByRole('heading', { level: 2, name: 'Patches' }).waitFor();
  assert.equal(new URL(page.url()).search, '');
  await (await interactive(list.getByRole('button', { name: 'Aktionen: Karte.png' }))).press('Enter');
  assert.equal(await list.getByRole('button', { name: 'Verschieben' }).count(), 0);

  // Narrow screens keep the field above the results and sort from a list.
  const phone = await browser.newPage({ viewport: { width: 390, height: 800 } });
  await signIn(phone, origin, 'Olga', 'Passwort-Dateien-1');
  await phone.goto(`${origin}/files`);
  const phoneSearch = await interactive(phone.getByRole('searchbox', { name: 'Dateien durchsuchen' }));
  await phoneSearch.fill('a');
  const phoneList = phone.getByRole('region', { name: 'Dateiliste' });
  await phoneList.getByRole('rowheader', { name: 'Karte.png' }).waitFor();
  assert.ok(await phoneSearch.isVisible());
  const sorting = phoneList.getByRole('combobox', { name: 'Sortieren nach' });
  await sorting.press('Enter');
  await phone.getByRole('option', { name: 'Name (A–Z)' }).click();
  assert.deepEqual(await phoneList.getByRole('rowheader').allInnerTexts(), ['anleitung.txt', 'Karte.png']);
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));

  const admin = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await signIn(admin, origin, 'Admin', 'Admin-Test-123');
  await openFiles(admin, origin);
  const adminList = admin.getByRole('region', { name: 'Dateiliste' });
  await (await interactive(adminList.getByRole('button', { name: 'Aktionen: Karte.png' }))).press('Enter');
  await adminList.getByRole('button', { name: 'Verschieben' }).press('Enter');
  const move = admin.getByRole('dialog', { name: 'Datei verschieben' });
  await move.getByRole('combobox', { name: 'Zielkategorie' }).press('Enter');
  await admin.keyboard.press('Enter');
  await move.getByRole('listitem').filter({ hasText: 'Orga' }).getByText('Hoch- und herunterladen → Herunterladen').waitFor();
  await move.getByRole('button', { name: 'Verschieben' }).press('Enter');
  await move.getByText('Die Datei wurde verschoben.').waitFor();
  assert.equal(await sql("SELECT c.name FROM files f JOIN file_categories c ON c.id = f.category_id WHERE f.name = 'Karte.png'"), 'Material');
  // The other window follows without reloading.
  await list.getByRole('rowheader', { name: 'Karte.png' }).waitFor({ state: 'detached' });

  // Without the live connection the own change shows as well.
  const offline = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await offline.routeWebSocket(/socket\.io/, (socket) => socket.close());
  await offline.route('**/socket.io/**', (route) => route.abort());
  await signIn(offline, origin, 'Olga', 'Passwort-Dateien-1');
  await openFiles(offline, origin);
  const offlineList = offline.getByRole('region', { name: 'Dateiliste' });
  await (await interactive(offlineList.getByRole('button', { name: 'Aktionen: anleitung.txt' }))).press('Enter');
  await offlineList.getByRole('button', { name: 'Umbenennen' }).press('Enter');
  const renameOffline = offline.getByRole('dialog', { name: 'Datei umbenennen' });
  await renameOffline.getByLabel('Neuer Name').fill('lies-mich.txt');
  await renameOffline.getByLabel('Neuer Name').press('Enter');
  await offlineList.getByRole('rowheader', { name: 'lies-mich.txt' }).waitFor();
});

test("A file can be shared into the chat; the card follows each reader's permission.", async (t) => {
  const { installation: { sql }, origin, filesDir } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Dateien-1');
  const content = Buffer.from('patch-inhalt');
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Tina', 'Tina', 'Teil', '${hash}'), ('Nora', 'Nora', 'Nord', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Tina';
    INSERT INTO file_categories (name) VALUES ('Patches');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, i.participant_group_id, 'download' FROM file_categories c, installation i;
  `);
  const storageKey = randomUUID();
  await writeFile(join(filesDir, 'content', storageKey), content);
  await sql(`INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
    SELECT c.id, 'patch.zip', '${storageKey}', ${content.length}, 'application/zip',
           decode('${createHash('sha256').update(content).digest('hex')}', 'hex'), a.id
    FROM file_categories c, accounts a WHERE a.nickname = 'Admin'`);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const signedIn = async (nickname: string) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
    const page = await context.newPage();
    await signIn(page, origin, nickname, 'Passwort-Dateien-1');
    return page;
  };

  const tina = await signedIn('Tina');
  await openFiles(tina, origin);
  await (await interactive(tina.getByRole('button', { name: 'Aktionen: patch.zip' }))).click();
  await tina.getByRole('button', { name: 'Im Chat teilen' }).click();
  const dialog = tina.getByRole('dialog', { name: 'Im Chat teilen' });
  await dialog.getByRole('combobox', { name: 'Chat' }).click();
  await dialog.getByRole('option', { name: '# Allgemein' }).click();
  await dialog.getByRole('button', { name: 'Teilen' }).click();
  await dialog.getByText('„patch.zip“ wurde in „Allgemein“ geteilt.').waitFor();
  await dialog.getByRole('link', { name: 'Zum Chat' }).click();

  const log = tina.getByRole('log', { name: 'Nachrichten in Allgemein' });
  const link = log.getByRole('link', { name: 'Herunterladen: patch.zip' });
  await link.waitFor();
  await log.getByText('12 B · Patches', { exact: true }).waitFor();
  // The message was only the link, so the card stands in for it.
  assert.equal(await log.getByText(`${origin}/files/`).count(), 0);
  const [download] = await Promise.all([tina.waitForEvent('download'), link.click()]);
  assert.equal(download.suggestedFilename(), 'patch.zip');
  assert.deepEqual(await readFile(await download.path()), content);

  const nora = await signedIn('Nora');
  const navigation = nora.getByRole('navigation', { name: 'Hauptnavigation' });
  await navigation.getByRole('link', { name: 'Chat', exact: true }).click();
  const noraLog = nora.getByRole('log', { name: 'Nachrichten in Allgemein' });
  await noraLog.getByText('Keine Berechtigung für diese Datei').waitFor();
  assert.equal(await noraLog.getByText('patch.zip').count(), 0);
  assert.equal(await noraLog.getByRole('link', { name: /Herunterladen/ }).count(), 0);

  // Deleting the file reaches the open chat without reloading.
  const admin = await browser.newPage();
  await signIn(admin, origin, 'Admin', 'Admin-Test-123');
  await openFiles(admin, origin);
  await (await interactive(admin.getByRole('button', { name: 'Aktionen: patch.zip' }))).click();
  await admin.getByRole('button', { name: 'Löschen' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Endgültig löschen' }).click();
  await log.getByText('Datei nicht mehr vorhanden').waitFor();
  await noraLog.getByText('Datei nicht mehr vorhanden').waitFor();
});

test('Without a free slot the download does not start but explains why.', async (t) => {
  const { installation: { sql }, origin, filesDir, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Dateien-1');
  const key = randomUUID();
  // Sparse zeros of 30 MB; the bandwidth keeps the first download running.
  await writeFile(join(filesDir, 'content', key), '');
  await truncate(join(filesDir, 'content', key), 30_000_000);
  await sql(`
    UPDATE installation SET download_bandwidth_mb = 1, download_max_per_account = 1, download_free_below_mb = 1;
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teil', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Tina';
    INSERT INTO file_categories (name) VALUES ('Patches');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, i.participant_group_id, 'download' FROM file_categories c, installation i;
    INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
      SELECT c.id, 'spiel.zip', '${key}', 30000000, 'application/zip', sha256('x'), a.id
      FROM file_categories c, accounts a WHERE a.nickname = 'Admin';
  `);
  const cookie = (await login('Tina', 'Passwort-Dateien-1')).headers.getSetCookie()[0]!.split(';')[0]!;
  const running = await request(`/files/${await sql('SELECT id FROM files')}`, { headers: { Cookie: cookie } });
  t.after(() => running.body?.cancel().catch(() => undefined));

  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const tina = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();
  await signIn(tina, origin, 'Tina', 'Passwort-Dateien-1');
  await openFiles(tina, origin);
  let downloads = 0;
  tina.on('download', () => { downloads += 1; });
  // An archive has its own icon in front of the name.
  await tina.locator('.file-tile[data-kind="archive"]').waitFor();
  await (await interactive(tina.getByRole('link', { name: 'Herunterladen: spiel.zip' }))).press('Enter');
  await tina.getByText('Du hast bereits einen Download laufen. Warte, bis er fertig ist.').waitFor();
  assert.equal(downloads, 0);
  assert.match(tina.url(), /\/files(\/categories\/\d+)?$/);
});
