import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { open as openFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Locator } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openAdminArea } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSession } from '../fixtures/session';

// Chooses an option of a design-system select by keyboard.
async function choose(dialog: Locator, group: string, option: string) {
  const select = dialog.getByRole('combobox', { name: group });
  await select.press('Enter');
  await dialog.getByRole('option', { name: option, exact: true }).waitFor();
  await select.press('Home');
  const options = await dialog.getByRole('listbox', { name: group }).getByRole('option').allInnerTexts();
  for (let step = 0; step < options.indexOf(option); step += 1) await select.press('ArrowDown');
  await select.press('Enter');
  await dialog.getByText(`Die Freigabe für „${group}“ wurde gespeichert.`).waitFor();
}

test('Categories created in the administration appear live in the catalogue once granted.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Dateien-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Tina';
    INSERT INTO groups (name) VALUES ('Orga');
  `);
  const participants = await installation.sql('SELECT g.name FROM groups g JOIN installation i ON i.participant_group_id = g.id');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, password: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await openSession(page, origin, nickname, password);
    return page;
  };

  const tina = await open('Tina', 'Passwort-Dateien-1');
  await tina.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Dateien', exact: true }).click();
  const categories = tina.getByRole('region', { name: 'Kategorien' });
  const files = tina.getByRole('region', { name: 'Dateiliste' });
  await categories.getByText('Für dich ist noch keine Kategorie freigegeben.').waitFor();
  // Participants get no way into the management.
  assert.equal(await categories.getByRole('link').count(), 0);

  const admin = await open('Admin', 'Admin-Test-123');
  await openAdminArea(admin);
  await admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Dateiablage' }).press('Enter');
  await admin.waitForURL('**/admin/files');
  await admin.getByRole('meter', { name: 'Speicher der Dateiablage' }).waitFor();
  await admin.getByText(/^0 B belegt · .+ frei$/).waitFor();

  const createCategory = async (name: string) => {
    await admin.getByRole('button', { name: 'Kategorie anlegen' }).press('Enter');
    const dialog = admin.getByRole('dialog', { name: 'Kategorie anlegen' });
    await dialog.getByLabel('Name der Kategorie').fill(name);
    await dialog.getByLabel('Name der Kategorie').press('Enter');
    return dialog;
  };
  const closeDialog = (dialog: Locator) => dialog.getByRole('button', { name: 'Schließen' }).press('Enter');

  const created = await createCategory('Patches');
  await created.getByText('Die Kategorie wurde angelegt.').waitFor();
  await closeDialog(created);
  const list = admin.getByRole('list', { name: 'Kategorien der Dateiablage' });
  await list.getByText('Nur Admins').waitFor();
  const details = (name: string) => admin.getByRole('complementary', { name: `Details: ${name}` });
  const select = async (name: string) => {
    await (await interactive(list.getByRole('link', { name: new RegExp(`^${name}`) }))).press('Enter');
    await details(name).waitFor();
  };
  const act = async (name: string, action: string) => {
    await select(name);
    await details(name).getByRole('button', { name: action }).press('Enter');
  };

  // A taken name is reported in the dialog.
  const duplicate = await createCategory('patches');
  await duplicate.getByRole('alert').filter({ hasText: 'Eine Kategorie mit diesem Namen gibt es bereits.' }).waitFor();
  await duplicate.getByRole('button', { name: 'Abbrechen' }).press('Enter');

  await act('Patches', 'Freigaben ändern');
  const grants = admin.getByRole('dialog', { name: 'Freigaben' });
  await choose(grants, participants, 'Herunterladen');
  await choose(grants, 'Orga', 'Hoch- und herunterladen');
  await closeDialog(grants);
  await list.getByText('Orga: Hoch- und herunterladen', { exact: true }).waitFor();
  await list.getByText(`${participants}: Herunterladen`, { exact: true }).waitFor();

  // The released category appears in the open catalogue without reloading.
  const entry = categories.getByRole('link', { name: 'Patches' });
  await entry.waitFor();
  await files.getByRole('heading', { level: 2, name: 'Patches' }).waitFor();
  await entry.press('Enter');
  await tina.waitForURL(/\/files\/categories\/\d+$/);
  assert.equal(await entry.getAttribute('aria-current'), 'page');
  assert.equal(await tina.title(), 'Patches – Leetnet');
  await files.getByText('0 Dateien · 0 B').waitFor();
  await files.getByText('Nur herunterladen').waitFor();
  await files.getByText('Noch keine Dateien in dieser Kategorie.').waitFor();

  // Narrow screens show the category alone; "Back" leads to the list.
  await tina.setViewportSize({ width: 390, height: 800 });
  assert.equal(await categories.count(), 0);
  await files.getByRole('link', { name: 'Zurück' }).press('Enter');
  await tina.waitForURL(`${origin}/files`);
  await entry.waitFor();
  assert.equal(await files.count(), 0);
  await entry.press('Enter');
  await tina.waitForURL(/\/files\/categories\/\d+$/);
  await tina.setViewportSize({ width: 1280, height: 800 });

  // Renaming and reordering reach the catalogue, too.
  await closeDialog(await createCategory('Treiber'));
  await act('Treiber', 'Nach oben');
  await list.getByRole('listitem').first().getByRole('link', { name: /^Treiber/ }).waitFor();
  await details('Treiber').getByText('1 von 2').waitFor();
  assert.equal(await details('Treiber').getByRole('button', { name: 'Nach oben' }).isDisabled(), true);
  await act('Patches', 'Umbenennen');
  const rename = admin.getByRole('dialog', { name: 'Kategorie umbenennen' });
  await rename.getByLabel('Neuer Name').fill('Spiele-Patches');
  await rename.getByLabel('Neuer Name').press('Enter');
  await rename.getByText('Die Kategorie wurde umbenannt.').waitFor();
  await closeDialog(rename);
  await files.getByRole('heading', { level: 2, name: 'Spiele-Patches' }).waitFor();

  // A category with files offers no deletion and names their number.
  await installation.sql(`
    INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
    SELECT c.id, 'patch.zip', gen_random_uuid(), 1500, 'application/zip', sha256('x'), a.id
    FROM file_categories c, accounts a WHERE c.name = 'Spiele-Patches' AND a.nickname = 'Admin'`);
  await act('Spiele-Patches', 'Kategorie löschen');
  const blocked = admin.getByRole('dialog', { name: 'Kategorie „Spiele-Patches“ löschen' });
  await blocked.getByText('enthält 1 Datei und kann nicht gelöscht werden.').waitFor();
  assert.deepEqual(await blocked.getByRole('button').allInnerTexts(), ['Schließen']);
  await closeDialog(blocked);

  // Revoking the access of the open category says so and removes the entry.
  await act('Spiele-Patches', 'Freigaben ändern');
  await choose(grants, participants, 'Kein Zugriff');
  await closeDialog(grants);
  await files.getByText('Du hast keinen Zugriff mehr auf diese Kategorie.').waitFor();
  await categories.getByText('Für dich ist noch keine Kategorie freigegeben.').waitFor();

  await act('Treiber', 'Kategorie löschen');
  const remove = admin.getByRole('dialog', { name: 'Kategorie „Treiber“ löschen' });
  await remove.getByRole('button', { name: 'Endgültig löschen' }).press('Enter');
  await remove.getByText('Die Kategorie wurde gelöscht.').waitFor();
  await closeDialog(remove);
  await list.getByRole('link', { name: /^Treiber/ }).waitFor({ state: 'detached' });
});

test('Admins cancel an open upload under Administration → Files.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Dateien-1');
  // The partial content itself is not needed: cancelling also removes a session whose content is already gone.
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO file_categories (name) VALUES ('Patches');
    INSERT INTO upload_sessions
      (account_id, category_id, file_name, mime_type, storage_key, source_last_modified, declared_size, received_bytes)
    SELECT a.id, c.id, 'Spiel.zip', 'application/zip', gen_random_uuid(), now(), 4000000, 1000000
    FROM accounts a, file_categories c WHERE a.nickname = 'Tina';
  `);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await openSession(admin, origin, 'Admin', 'Admin-Test-123');

  await openAdminArea(admin);
  await admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Dateiablage' }).press('Enter');
  await admin.waitForURL('**/admin/files');
  await admin.getByRole('navigation', { name: 'Dateiablage' }).getByRole('link', { name: 'Uploads', exact: true }).press('Enter');
  await admin.waitForURL('**/admin/files/uploads');
  const row = admin.getByRole('table', { name: 'Offene Uploads' }).getByRole('row', { name: /Spiel\.zip/ });
  await row.getByText('1,0 MB von 4,0 MB').waitFor();
  await row.getByRole('cell', { name: 'Tina', exact: true }).waitFor();

  await (await interactive(row.getByRole('button', { name: 'Aktionen: Spiel.zip' }))).press('Enter');
  await admin.getByRole('button', { name: 'Abbrechen: Spiel.zip' }).press('Enter');
  const dialog = admin.getByRole('dialog', { name: 'Upload „Spiel.zip“ abbrechen' });
  await dialog.getByRole('button', { name: 'Upload abbrechen' }).press('Enter');
  await dialog.getByText('Der Upload wurde abgebrochen, sein Speicher ist wieder frei.').waitFor();
  await dialog.getByRole('button', { name: 'Schließen' }).press('Enter');
  await admin.getByText('Keine offenen Uploads.').waitFor();
  assert.equal(await installation.sql('SELECT count(*) FROM upload_sessions'), '0');

  // The maximum size per file, on the same view.
  await admin.getByLabel('Höchstgröße je Datei in MB').fill('20000');
  await admin.getByRole('button', { name: 'Speichern' }).press('Enter');
  await admin.getByText('Die Höchstgröße wurde gespeichert und gilt für neue Uploads.').waitFor();
  assert.equal(await admin.getByLabel('Höchstgröße je Datei in MB').inputValue(), '20000');
  assert.equal(await installation.sql('SELECT upload_max_file_mb FROM installation'), '20000');
});

test('Admins see running downloads under Administration → Files, cancel one and change the limits.', async (t) => {
  const { installation, origin, filesDir, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Dateien-1');
  const key = randomUUID();
  const handle = await openFile(join(filesDir, 'content', key), 'wx');
  await handle.truncate(60_000_000);
  await handle.close();
  await installation.sql(`
    UPDATE installation SET download_bandwidth_mb = 1, download_free_below_mb = 1;
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Tina';
    INSERT INTO file_categories (name) VALUES ('Patches');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, i.participant_group_id, 'download' FROM file_categories c, installation i;
    INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
      SELECT c.id, 'Spiel.zip', '${key}', 60000000, 'application/zip', sha256('x'), a.id
      FROM file_categories c, accounts a WHERE a.nickname = 'Admin';
  `);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await openSession(admin, origin, 'Admin', 'Admin-Test-123');

  await openAdminArea(admin);
  await admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Dateiablage' }).press('Enter');
  await admin.waitForURL('**/admin/files');
  await admin.getByRole('navigation', { name: 'Dateiablage' }).getByRole('link', { name: 'Downloads' }).press('Enter');
  await admin.waitForURL('**/admin/files/downloads');
  await admin.getByText('Keine laufenden Downloads.').waitFor();

  // A download of a participant, which nobody reads to the end; it appears without reloading.
  const cookie = (await login('Tina', 'Passwort-Dateien-1')).headers.getSetCookie()[0]!.split(';')[0]!;
  const id = await installation.sql('SELECT id FROM files');
  const download = await request(`/files/${id}`, { headers: { Cookie: cookie } });
  t.after(() => download.body?.cancel().catch(() => undefined));
  const row = admin.getByRole('table', { name: 'Laufende Downloads' }).getByRole('row', { name: /Spiel\.zip/ });
  await row.getByRole('cell', { name: 'Tina', exact: true }).waitFor();
  await row.getByText(/von 60,0 MB$/).waitFor();
  await row.getByText(/\/s$/).waitFor();

  await (await interactive(row.getByRole('button', { name: 'Aktionen: Spiel.zip (Tina)' }))).press('Enter');
  await admin.getByRole('button', { name: 'Abbrechen: Spiel.zip (Tina)' }).press('Enter');
  const dialog = admin.getByRole('dialog', { name: 'Download „Spiel.zip“ abbrechen' });
  await dialog.getByRole('button', { name: 'Download abbrechen' }).press('Enter');
  await dialog.getByText('Der Download wurde abgebrochen.').waitFor();
  await dialog.getByRole('button', { name: 'Schließen' }).press('Enter');
  await admin.getByText('Keine laufenden Downloads.').waitFor();

  const limits = admin.getByRole('region', { name: 'Einstellungen' });
  await limits.getByLabel('Gesamtbandbreite in MB/s').fill('40');
  await limits.getByLabel('Gleichzeitige große Downloads je Konto').fill('3');
  await limits.getByRole('button', { name: 'Speichern' }).press('Enter');
  await limits.getByText('Die Einstellungen wurden gespeichert und gelten sofort.').waitFor();
  assert.equal(await limits.getByLabel('Gesamtbandbreite in MB/s').inputValue(), '40');
  assert.equal(await installation.sql(
    "SELECT download_bandwidth_mb || ':' || download_max_per_account || ':' || download_free_below_mb FROM installation"), '40:3:1');
});
