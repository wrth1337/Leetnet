import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { openRowMenu } from '../fixtures/row-menu';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive, openAdminArea, openSidebar } from '../fixtures/user-menu';

async function setUp(t: Parameters<typeof startInstalledWebApp>[0]) {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const admin = await (await browser.newContext()).newPage();
  await admin.goto(origin);
  await admin.getByLabel('Nickname').fill('Admin');
  await admin.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([admin.waitForURL('**/account'), admin.getByLabel('Passwort').press('Enter')]);
  return { installation, admin };
}

const open = async (page: Page, name: string, address: string) => {
  await openSidebar(page);
  const link = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name, exact: true });
  await Promise.all([page.waitForURL(address), (await interactive(link)).press('Enter')]);
};

test('A programme item changed in the meantime keeps the new location when the time is saved over it.', async (t) => {
  const { installation, admin } = await setUp(t);
  await installation.sql(`INSERT INTO schedule_items (title, starts_at, author_id)
    SELECT 'Siegerehrung', '2026-12-11 18:00+01', initial_admin_id FROM installation`);
  const stored = () => installation.sql(`SELECT concat_ws('|', location, to_char(starts_at AT TIME ZONE 'Europe/Berlin', 'HH24:MI'), version) FROM schedule_items`);
  const elsewhere = (change: string) => installation.sql(`UPDATE schedule_items SET ${change}, version = version + 1, updated_at = CURRENT_TIMESTAMP`);

  await open(admin, 'Programm', '**/schedule');
  await openRowMenu(admin, 'Siegerehrung');
  await admin.getByRole('button', { name: 'Bearbeiten' }).press('Enter');
  const editor = admin.getByRole('dialog', { name: 'Programmpunkt bearbeiten' });
  const conflict = admin.getByRole('dialog', { name: /geändert$/ });
  const save = editor.getByRole('button', { name: 'Speichern', exact: true });

  await elsewhere("location = 'Bühne'");
  await editor.getByLabel('Beginn').fill('2026-12-11T20:00');
  await save.press('Enter');
  await conflict.waitFor();
  assert.equal(await stored(), 'Bühne|18:00|2');

  // Loading the newer version shows it in the fields and keeps what was typed next to them.
  await conflict.getByRole('button', { name: 'Neuere Fassung laden' }).press('Enter');
  await conflict.waitFor({ state: 'hidden' });
  assert.equal(await editor.getByLabel('Ort (optional)').first().inputValue(), '');
  const kept = editor.getByRole('region', { name: 'Deine Eingabe' });
  assert.match(await kept.getByLabel('Beginn').inputValue(), /11\.12.*20:00/);
  assert.equal(await editor.locator('#edit-schedule-location').inputValue(), 'Bühne');
  await kept.getByRole('button', { name: 'Ausblenden' }).press('Enter');

  // Saving the own version over a newer one only takes what was changed here.
  await elsewhere("location = 'Halle'");
  await editor.getByLabel('Beginn').fill('2026-12-11T21:00');
  await save.press('Enter');
  await conflict.getByRole('button', { name: 'Trotzdem meine Fassung speichern' }).press('Enter');
  await editor.getByText('Der Programmpunkt wurde gespeichert.').waitFor();
  assert.equal(await stored(), 'Halle|21:00|4');
});

test('An announcement changed in the meantime is not overwritten, and an untouched poll follows the newer one.', async (t) => {
  const { installation, admin } = await setUp(t);
  await installation.sql(`
    INSERT INTO announcements (author_id, title, body) SELECT initial_admin_id, 'Abendessen', 'Um 19 Uhr.' FROM installation;
    INSERT INTO announcement_polls (announcement_id, question, multiple_choice) SELECT id, 'Was essen wir?', false FROM announcements;
    INSERT INTO announcement_poll_options (announcement_id, position, label)
      SELECT a.id, o.position, o.label FROM announcements a CROSS JOIN (VALUES (0, 'Pizza'), (1, 'Nudeln')) o(position, label);
  `);
  const stored = () => installation.sql(`SELECT concat_ws('|', body, question, a.version) FROM announcements a JOIN announcement_polls p ON p.announcement_id = a.id`);
  const elsewhere = (body: string, question: string) => installation.sql(`
    UPDATE announcements SET body = '${body}', version = version + 1, updated_at = CURRENT_TIMESTAMP;
    UPDATE announcement_polls SET question = '${question}'`);

  await Promise.all([admin.waitForURL('**/admin/settings'), openAdminArea(admin)]);
  await Promise.all([admin.waitForURL('**/admin/announcements'),
    admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Ankündigungen' }).press('Enter')]);
  await openRowMenu(admin, 'Abendessen');
  await Promise.all([admin.waitForURL('**/edit'), admin.getByRole('link', { name: 'Bearbeiten' }).press('Enter')]);
  const text = admin.locator('#content-body');
  const save = admin.getByRole('button', { name: 'Speichern', exact: true });
  const conflict = admin.getByRole('dialog', { name: /geändert$/ });

  await elsewhere('Um 20 Uhr.', 'Was trinken wir?');
  await text.fill('Um 21 Uhr.');
  await save.press('Enter');
  await conflict.waitFor();
  // The untouched poll follows the newer version, so it is no difference to decide about.
  assert.match(await conflict.getByRole('group', { name: 'Neuere Fassung' }).innerText(), /Um 20 Uhr\./);
  assert.equal(await conflict.getByText('Was trinken wir?').count(), 0);
  await conflict.getByRole('button', { name: 'Trotzdem meine Fassung speichern' }).press('Enter');
  await admin.getByText('Die Ankündigung ist gespeichert.').waitFor();
  assert.equal(await stored(), 'Um 21 Uhr.|Was trinken wir?|3');
  assert.equal(await admin.locator('#poll-question').inputValue(), 'Was trinken wir?');

  // Loading the newer version brings its text and poll into the form.
  await elsewhere('Um 22 Uhr.', 'Was spielen wir?');
  await text.fill('Um 23 Uhr.');
  await save.press('Enter');
  await conflict.getByRole('button', { name: 'Neuere Fassung laden' }).press('Enter');
  await conflict.waitFor({ state: 'hidden' });
  assert.equal(await text.inputValue(), 'Um 22 Uhr.');
  assert.equal(await admin.locator('#poll-question').inputValue(), 'Was spielen wir?');
  assert.equal(await admin.getByRole('region', { name: 'Deine Eingabe' }).getByLabel('Text').inputValue(), 'Um 23 Uhr.');
});

test('A tournament, its round times and the projector view changed in the meantime are not overwritten.', async (t) => {
  const { installation, admin } = await setUp(t);
  await installation.sql(`INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, created_by)
    SELECT 'Kicker', 'knockout', 8, '2030-06-01 18:00+02', '2030-06-01 18:00+02', initial_admin_id FROM installation`);
  const conflict = admin.getByRole('dialog', { name: /geändert$/ });
  const load = conflict.getByRole('button', { name: 'Neuere Fassung laden' });
  const overwrite = conflict.getByRole('button', { name: 'Trotzdem meine Fassung speichern' });
  const kept = admin.getByRole('region', { name: 'Deine Eingabe' });

  await open(admin, 'Turniere', '**/tournaments');
  await Promise.all([admin.waitForURL(/\/tournaments\/\d+$/), admin.getByRole('link', { name: 'Kicker' }).press('Enter')]);

  // Round times.
  await openRowMenu(admin, 'Kicker');
  await admin.getByRole('button', { name: 'Rundenzeiten' }).press('Enter');
  const times = admin.getByRole('dialog', { name: 'Rundenzeiten' });
  const final = times.getByLabel('Finale (optional)', { exact: true });
  await installation.sql(`INSERT INTO tournament_round_times SELECT id, 'semifinal', '2030-06-01 19:00+02' FROM tournaments;
    UPDATE tournaments SET round_times_version = 2, round_times_edited_at = CURRENT_TIMESTAMP`);
  await final.fill('2030-06-01T21:00');
  await times.getByRole('button', { name: 'Speichern' }).press('Enter');
  // The untouched semifinal follows the newer version.
  await overwrite.press('Enter');
  await times.waitFor({ state: 'hidden' });
  assert.equal(await installation.sql(`SELECT string_agg(round_key || ' ' || to_char(starts_at AT TIME ZONE 'Europe/Berlin', 'HH24:MI'), ', ' ORDER BY starts_at) FROM tournament_round_times`),
    'semifinal 19:00, final 21:00');

  // The tournament form.
  const stored = () => installation.sql(`SELECT concat_ws('|', title, location, version) FROM tournaments`);
  const elsewhere = (change: string) => installation.sql(`UPDATE tournaments SET ${change}, version = version + 1, edited_at = CURRENT_TIMESTAMP`);
  await openRowMenu(admin, 'Kicker');
  await Promise.all([admin.waitForURL('**/edit'), admin.getByRole('link', { name: 'Bearbeiten' }).press('Enter')]);
  const title = admin.locator('#tournament-title');
  const location = admin.locator('#tournament-location');
  const save = admin.getByRole('button', { name: 'Speichern', exact: true });
  await elsewhere("location = 'Bühne'");
  await title.fill('Kicker-Cup');
  await save.press('Enter');
  await load.press('Enter');
  await conflict.waitFor({ state: 'hidden' });
  assert.equal(await title.inputValue(), 'Kicker');
  assert.equal(await location.inputValue(), 'Bühne');
  assert.equal(await kept.getByLabel('Titel').inputValue(), 'Kicker-Cup');
  await kept.getByRole('button', { name: 'Ausblenden' }).press('Enter');
  assert.equal(await stored(), 'Kicker|Bühne|2');

  await elsewhere("location = 'Halle'");
  await title.fill('Kicker-Cup');
  await Promise.all([save.press('Enter'), conflict.waitFor()]);
  await Promise.all([admin.waitForURL(/\/tournaments\/\d+$/), overwrite.press('Enter')]);
  assert.equal(await stored(), 'Kicker-Cup|Halle|4');

  // The projector view.
  await Promise.all([admin.waitForURL('**/admin/settings'), openAdminArea(admin)]);
  await Promise.all([admin.waitForURL('**/admin/screen'),
    admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Beamer-Ansicht' }).press('Enter')]);
  const section = admin.getByRole('region', { name: 'Beamer-Ansicht', exact: true });
  const seconds = section.getByLabel('Anzeigedauer je Folie in Sekunden');
  await installation.sql(`UPDATE installation SET screen_slide_seconds = 60, screen_version = screen_version + 1,
    screen_edited_at = CURRENT_TIMESTAMP`);
  await section.getByRole('checkbox', { name: 'Leiste mit Zahlen unter den Folien' }).press('Space');
  await section.getByRole('button', { name: 'Speichern', exact: true }).press('Enter');
  await overwrite.press('Enter');
  await section.getByText('wurden gespeichert').waitFor();
  assert.equal(await seconds.inputValue(), '60');
  assert.equal(await installation.sql(`SELECT concat_ws('|', screen_slide_seconds, array_to_string(screen_hidden_parts, ','), screen_version) FROM installation`),
    '60|bar|3');
});
