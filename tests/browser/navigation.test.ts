import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { interactive, openUserMenuEntry } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

// An admin whose upload to "Patches" is held after its first chunk until `release` is called.
async function startUpload(t: Parameters<typeof startInstalledWebApp>[0]) {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123', { env: { LEETNET_UPLOAD_CHUNK_MB: '1' } });
  await sql("INSERT INTO file_categories (name) VALUES ('Patches')");
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  let release = () => {};
  const released = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/files/uploads/*', async (route) => {
    if (route.request().method() === 'PATCH' && route.request().headers()['upload-offset'] !== '0') await released;
    await route.continue();
  });
  const questions: string[] = [];
  page.on('dialog', (dialog) => { questions.push(dialog.type()); void dialog.accept(); });

  await follow(page, page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Dateien', exact: true }), '/files');
  const list = page.getByRole('region', { name: 'Dateiliste' });
  const chooser = page.waitForEvent('filechooser');
  await (await interactive(list.getByRole('button', { name: 'Hochladen' }).first())).press('Enter');
  await (await chooser).setFiles({ name: 'patch.zip', mimeType: 'application/zip', buffer: Buffer.alloc(2 * 1024 * 1024 + 1) });
  await page.getByRole('region', { name: 'Uploads' }).getByText('Uploads (0 von 1 fertig)').waitFor();

  // Survives only as long as the document is not loaded anew.
  await page.evaluate(() => { document.documentElement.dataset.sameDocument = 'yes'; });
  let connections = 0;
  page.on('websocket', () => { connections += 1; });

  // Releases the held chunk and checks that nothing along the way loaded a page, reconnected or asked.
  const finish = async () => {
    release();
    await follow(page, page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Dateien', exact: true }), '/files');
    await page.getByRole('region', { name: 'Uploads' }).getByText('Uploads (1 von 1 fertig)').waitFor();
    await page.getByRole('region', { name: 'Dateiliste' }).getByRole('rowheader', { name: 'patch.zip' }).waitFor();
    assert.equal(await page.locator('html').getAttribute('data-same-document'), 'yes');
    assert.equal(connections, 0);
    assert.deepEqual(questions, []);
  };
  return { page, origin, finish };
}

async function follow(page: Page, link: Locator, path: string) {
  await Promise.all([page.waitForURL((url) => url.pathname === path), link.click()]);
}

test('Ein laufender Upload übersteht den Seitenwechsel über Seitenleiste, Marke, Benutzermenü und Inhaltslinks.', async (t) => {
  const { page, finish } = await startUpload(t);
  const admin = page.getByRole('navigation', { name: 'Verwaltung' });
  const heading = (name: string) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor();

  await follow(page, admin.getByRole('link', { name: 'Dateiablage' }), '/admin/files');
  await follow(page, page.getByRole('link', { name: 'Offene Uploads' }), '/admin/files/uploads');
  await follow(page, admin.getByRole('link', { name: 'Einstellungen' }), '/admin/settings');
  await follow(page, page.getByRole('link', { name: /zur Startseite$/ }), '/');
  // The overview of the administration on the start page.
  await follow(page, page.locator('.home-figure[href="/admin/participants"]'), '/admin/participants');
  await heading('Teilnehmer');
  await openUserMenuEntry(page, 'Mein Konto');
  await page.waitForURL('**/account');
  await follow(page, page.getByRole('link', { name: 'Zur Verwaltung' }), '/admin');
  await follow(page, admin.getByRole('link', { name: 'Seiten' }), '/admin/pages');
  await follow(page, page.getByRole('link', { name: 'Neue Seite' }), '/admin/pages/new');
  // Breadcrumb of the editor.
  await follow(page, page.getByRole('navigation', { name: 'Brotkrumenpfad' }).getByRole('link', { name: 'Seiten' }), '/admin/pages');
  await finish();
});

test('Der Editor fragt bei ungespeichertem Text selbst, bevor er ohne Neuladen verlassen wird.', async (t) => {
  const { page, finish } = await startUpload(t);
  const admin = page.getByRole('navigation', { name: 'Verwaltung' });
  await follow(page, admin.getByRole('link', { name: 'Seiten' }), '/admin/pages');
  await follow(page, page.getByRole('link', { name: 'Neue Seite' }), '/admin/pages/new');
  const title = page.getByLabel('Titel');
  await title.fill('Entwurf');
  const question = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  const keep = async () => {
    await question.getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await question.waitFor({ state: 'hidden' });
    assert.equal(new URL(page.url()).pathname, '/admin/pages/new');
    assert.equal(await title.inputValue(), 'Entwurf');
  };

  await admin.getByRole('link', { name: 'Einstellungen' }).click();
  await question.waitFor();
  await keep();
  // The browser's back button.
  await page.evaluate(() => window.history.back());
  await question.waitFor();
  await keep();
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await question.waitFor();
  await keep();

  await title.fill('Entwurf 2');
  await page.evaluate(() => window.history.back());
  await question.waitFor();
  await Promise.all([
    page.waitForURL((url) => url.pathname === '/admin/pages'),
    question.getByRole('button', { name: 'Verwerfen' }).click(),
  ]);
  await finish();
});
