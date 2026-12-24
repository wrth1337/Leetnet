import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { solidPng } from '../fixtures/images';
import { startInstalledWebApp } from '../fixtures/web-app';

const picture = (name: string, buffer: Buffer = solidPng(40, 90, 200)) => ({ name, mimeType: 'image/png', buffer });

test('Images are added to a page with the button, by dropping and by pasting, each with an alternative text.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await page.goto(origin);
  await Promise.all([page.waitForURL('**/pages/new'), page.getByRole('link', { name: 'Seite verfassen' }).first().press('Enter')]);
  await page.getByLabel('Titel').fill('Hallenplan');
  const text = page.getByLabel('Text', { exact: true });
  const save = page.getByRole('button', { name: 'Speichern' });
  const dialog = page.getByRole('dialog', { name: 'Bild einfügen' });
  const alternative = dialog.getByLabel('Alternativtext');
  await text.fill('Vorher\nNachher');
  await text.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(6, 6));

  // With the button, while the answer is held back: a placeholder stands in the text and saving waits.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/pages/images', async (route) => { await held; await route.continue(); });
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Bild', exact: true }).press('Enter');
  await (await chooser).setFiles(picture('halle.png'));
  await page.getByText('Ein Bild ist noch nicht eingefügt.').waitFor();
  assert.match(await text.inputValue(), /^Vorher\n\n\[Bild 1 wird hochgeladen … \d+ %\]\n\nNachher$/);
  assert.equal(await save.isDisabled(), true);
  release();
  await dialog.waitFor();
  await page.unroute('**/pages/images');

  // The alternative text is required, also when it only holds spaces.
  await alternative.fill('   ');
  await dialog.getByRole('button', { name: 'Einfügen', exact: true }).press('Enter');
  await dialog.getByText('Gib einen Alternativtext ein.').waitFor();
  assert.equal(await alternative.getAttribute('aria-invalid'), 'true');
  await alternative.fill('Halle [von oben]');
  await dialog.getByRole('combobox', { name: 'Größe' }).press('Enter');
  await dialog.getByRole('option', { name: 'Mittel' }).click();
  await alternative.press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  const first = await sql('SELECT max(id) FROM page_images');
  const withFirst = `Vorher\n\n![Halle (von oben)](image:${first}){medium}\n\nNachher`;
  assert.equal(await text.inputValue(), withFirst);

  // An image that is not wanted leaves the text as it was, and so does a file that is none.
  await page.locator('input[type="file"]').setInputFiles(picture('doch-nicht.png'));
  await dialog.getByRole('button', { name: 'Nicht einfügen' }).press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await text.inputValue(), withFirst);
  await page.locator('input[type="file"]').setInputFiles(picture('notizen.png', Buffer.from('<html></html>')));
  await page.getByText('notizen.png: Nur PNG-, JPEG-, GIF- und WebP-Bilder sind möglich.').waitFor();
  assert.equal(await text.inputValue(), withFirst);
  await page.locator('input[type="file"]').setInputFiles(picture('riesig.png', Buffer.alloc(10 * 1024 * 1024 + 1)));
  await page.getByText('riesig.png: Das Bild ist zu groß.').waitFor();
  assert.equal(await text.inputValue(), withFirst);

  // Pasted from the clipboard, then dropped on the field.
  const png = [...solidPng(200, 40, 40)];
  for (const [kind, name] of [['paste', 'ausschnitt.png'], ['drop', 'gezogen.png']] as const) {
    await text.evaluate((field: HTMLTextAreaElement, { kind, name, bytes }) => {
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], name, { type: 'image/png' }));
      field.dispatchEvent(kind === 'paste'
        ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
        : new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    }, { kind, name, bytes: png });
    await dialog.getByText(name).waitFor();
    await alternative.fill(name);
    await alternative.press('Enter');
    await dialog.waitFor({ state: 'hidden' });
  }
  assert.match(await text.inputValue(), /Nachher\n\n!\[ausschnitt\.png\]\(image:\d+\)\n\n!\[gezogen\.png\]\(image:\d+\)$/);

  // Saving gives the page the images its text names, and only those.
  await save.press('Enter');
  await page.getByText('Die Seite ist gespeichert.').waitFor();
  assert.equal(await sql('SELECT count(*) FILTER (WHERE page_id IS NOT NULL), count(*) FROM page_images'), '3|4');

  // For a saved page an image belongs to it at once.
  await page.locator('input[type="file"]').setInputFiles(picture('spaeter.png'));
  await alternative.fill('Später');
  await alternative.press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await sql("SELECT page_id IS NOT NULL FROM page_images WHERE name = 'spaeter.png'"), 't');

  // Announcements have no images.
  await page.goto(`${origin}/announcements/new`);
  await page.getByRole('toolbar', { name: 'Formatierung' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Bild', exact: true }).count(), 0);
});
