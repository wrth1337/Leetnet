// Takes the screenshots that the ui-review agent compares with docs/design-system.md. Not part of a test suite;
// start it with `npm run ui:screenshots -- <view>...`.
//
// A view is `[admin:|participant:|visitor:]<path>[>><name>]...`. The role defaults to admin; the buttons, links
// or options named after `>>` are clicked one after the other before the picture is taken, for dialogs, menus and
// the narrow sidebar; if that opens a file selection, a small file is chosen. Such a
// picture shows the viewport only, because overlays cover no more than that; the others show the whole page.
// `>>=import` and `>>=import-faulty` write a CSV into the account import (then `>>Vorschau`, `>>Anlegen`; creating
// adds accounts, so ask for that last), and `>>@print` shows the page as it prints.
// For toasts, `>>!announcement` publishes an announcement and `>>!message <nickname>` sends the signed-in account a
// direct message while the page is open. `>>~<name>` hovers the button or link instead of clicking it.
//
// The data below gives every view something to show. The ids are stable because each run starts from a fresh copy:
// accounts 1 Admin, 2 Tina (the participant), 3 Max, 4 a long nickname, 5 a disabled one; groups "Turnierleitung" (green),
// "Küche" and "Netzwerk und Technik" beside the built-in ones, all three with Tina; chat rooms 1 "Allgemein" and 2 "Turniere"; pages 1 (with subpage 2) and 3;
// announcement 4 with comments; Tina and Max share a seat, the long nickname has a long one, Admin has none; file categories 1 "Patches" (two files, participants download), 2 "Orga-Material"
// (admins only, one file) and 3 with a long name (participants upload, empty, with an unfinished upload of Tina that the upload
// panel offers to continue). Room 1 ends with file links: an available one, one Tina may not download and one
// to a deleted file. Tina's bell has a new announcement and two new conversations (one bundled, one from the long
// nickname) and the earlier announcement under "Früher". Room 1 holds one removed message. Both rooms have unread messages for Tina. Every picture
// starts from this read state, although opening a chat reads it.
// From the first view of exactly "/admin/files/downloads" or "/files/categories/1" on, three large downloads of
// patch-1.2.zip run, two of Tina (her limit) and one of the long nickname; ask for "/admin/files/downloads?empty"
// before them to see the list empty.
// From the first view of "/announcements?many" on there are 25 older announcements, so the overview offers
// "Weitere laden"; ask for "/announcements" before it to see the short list.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, type BrowserContext } from 'playwright';
import { io } from 'socket.io-client';
import { skins } from '../../src/domain/skins';
import { interactive } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Admin-Test-123';
const importCsv = `Vorname;Nachname;Platz;Gruppen
Nina;Neumann;C1;Turnierleitung
Maximiliane;Mustermann-Oberhausen;Tisch 3/4;
Jörg;Müller;;
`;
const imports: Record<string, string> = {
  import: importCsv,
  'import-faulty': `${importCsv};Ohnevorname;;
Lara;Lang;Ein viel zu langer Platzname;Gibtsnicht
`,
};
const widths = [{ width: 1280, height: 800 }, { width: 390, height: 844 }];
const nicknames = { admin: 'Admin', participant: 'Tina', visitor: null };
const folder = fileURLToPath(new URL('../../.cache/ui-review/', import.meta.url));

const seed = `
INSERT INTO accounts (nickname, first_name, last_name, password_hash, status)
SELECT v.nickname, v.first_name, v.last_name, a.password_hash, v.status
FROM accounts a, (VALUES
  (1, 'Tina', 'Tina', 'Berger', 'active'),
  (2, 'Max', 'Maximilian', 'Schulze-Hohenstein', 'active'),
  (3, 'KaeptnKartoffelbrei_9000', 'Karla', 'Kowalski', 'active'),
  (4, 'Ehemalig', 'Erik', 'Ehemals', 'disabled')
) AS v(position, nickname, first_name, last_name, status)
WHERE a.nickname = 'Admin'
ORDER BY v.position;
INSERT INTO group_memberships (account_id, group_id)
SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
-- Two accounts share a seat; the long nickname has the longest seat there can be.
UPDATE accounts SET seat = 'B12' WHERE nickname = 'Tina';
UPDATE accounts SET seat = 'b12' WHERE nickname = 'Max';
UPDATE accounts SET seat = 'Tisch 14, ganz außen' WHERE nickname = 'KaeptnKartoffelbrei_9000';
INSERT INTO groups (name, color) VALUES ('Turnierleitung', 'green');
INSERT INTO group_memberships (account_id, group_id)
SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname IN ('Tina', 'Max') AND g.name = 'Turnierleitung';
INSERT INTO groups (name, color) VALUES ('Küche', 'orange'), ('Netzwerk und Technik', 'blue');
INSERT INTO group_memberships (account_id, group_id)
SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Tina' AND g.name IN ('Küche', 'Netzwerk und Technik');

INSERT INTO pages (author_id, title, body, navigation_added_at)
VALUES (1, 'Anreise und Parken', E'## Anreise\\n\\nDie Halle liegt am **Nordring 12**.\\n\\n- Parken hinter der Halle\\n- Einlass ab 16 Uhr\\n\\n[Karte](https://example.test/karte)', CURRENT_TIMESTAMP);
INSERT INTO pages (author_id, title, body, parent_id) VALUES (1, 'Schlafplätze', 'Feldbetten stehen im Nebenraum.', 1);
INSERT INTO pages (author_id, title, body, navigation_added_at) VALUES (1, 'Turnierplan', 'Samstag ab 12 Uhr.', CURRENT_TIMESTAMP);
INSERT INTO announcements (author_id, title, body)
VALUES (1, 'Pizza kommt um 19 Uhr', 'Bestellungen bis **18 Uhr** an der Theke abgeben.');
INSERT INTO announcement_comments (announcement_id, author_id, body)
VALUES (4, 2, 'Gibt es auch eine vegetarische?'), (4, 1, 'Ja, zwei Sorten.');

INSERT INTO chat_rooms (name) VALUES ('Turniere');
INSERT INTO chat_room_grants (room_id, group_id, access) SELECT 2, participant_group_id, 'write' FROM installation;
INSERT INTO chat_room_grants (room_id, group_id, access) SELECT 2, id, 'write' FROM groups WHERE name = 'Turnierleitung';
INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
SELECT v.sender, 1, gen_random_uuid(), v.body, CURRENT_TIMESTAMP - make_interval(mins => v.age)
FROM (VALUES
  (2, 'Hat jemand ein LAN-Kabel übrig?', 12),
  (1, 'Am Infotisch liegen noch drei.', 10),
  (3, 'Der Server für die erste Runde läuft jetzt. Adresse steht auf der Seite „Turnierplan“, Passwort bekommt ihr bei der Turnierleitung.', 4)
) AS v(sender, body, age);
INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at, removed_at)
VALUES (3, 1, gen_random_uuid(), NULL, CURRENT_TIMESTAMP - interval '3 minutes', CURRENT_TIMESTAMP);
WITH conversation AS (
  INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (1, 2) RETURNING id
)
INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body)
SELECT 2, id, gen_random_uuid(), 'Bist du nachher beim Turnier dabei?' FROM conversation;

INSERT INTO file_categories (name) VALUES ('Patches'), ('Orga-Material'), ('Spielearchive und Installationsdateien fürs Wochenende');
INSERT INTO file_category_grants (category_id, group_id, access)
SELECT v.category, i.participant_group_id, v.access FROM installation i, (VALUES (1, 'download'), (3, 'upload')) AS v(category, access);
INSERT INTO file_category_grants (category_id, group_id, access) SELECT 1, id, 'upload' FROM groups WHERE name = 'Netzwerk und Technik';
INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
VALUES (1, 'patch-1.2.zip', gen_random_uuid(), 19812345678, 'application/zip', sha256('a'), 1),
       (1, 'karte.png', gen_random_uuid(), 482000, 'image/png', sha256('b'), 2);
INSERT INTO upload_sessions (account_id, category_id, file_name, mime_type, storage_key, source_last_modified, declared_size, received_bytes)
VALUES (2, 3, 'turnier-mods-komplett.zip', 'application/zip', gen_random_uuid(), CURRENT_TIMESTAMP, 19812345678, 7340032000),
       (4, 3, 'Aufzeichnung_Finale_Samstagabend_in_voller_Laenge_unbearbeitet.mkv', 'video/x-matroska', gen_random_uuid(), CURRENT_TIMESTAMP, 4200000000, 0);
`;

// Runs after the seed, so this content is younger than the accounts and counts as new for them.
const notifications = `
INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (2, 3), (2, 4);
INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
SELECT v.sender, c.id, gen_random_uuid(), v.body, clock_timestamp()
FROM (VALUES
  (1, 4, 'Ich habe die Kabel an den Infotisch gelegt, hole sie dir dort ab, wenn du Zeit hast.'),
  (2, 3, 'Bist du wach?'),
  (3, 3, 'Wir starten gleich.'),
  (4, 3, 'Kommst du zur zweiten Runde?')
) AS v(position, sender, body)
JOIN direct_conversations c ON c.first_account_id = 2 AND c.second_account_id = v.sender
ORDER BY v.position;
INSERT INTO announcements (author_id, title, body, created_at)
VALUES (1, 'Siegerehrung am Sonntag um 14 Uhr', 'Alle Turnierteams treffen sich in der Halle.', clock_timestamp());
INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
SELECT v.sender, v.room, gen_random_uuid(), v.body, clock_timestamp()
FROM (VALUES
  (1, 3, 1, 'Die zweite Runde beginnt in zehn Minuten.'),
  (2, 1, 1, 'Bitte alle auf den Turnierserver wechseln.'),
  (3, 3, 2, 'Gruppe B spielt zuerst.'),
  (4, 1, 2, 'Ergebnisse bitte an die Turnierleitung.')
) AS v(position, sender, room, body) ORDER BY v.position;
`;

function parse(view: string) {
  const [, role = 'admin', path, click] = view.match(/^(?:(admin|participant|visitor):)?(\/.*?)(?:>>(.+))?$/) ?? [];
  assert.ok(path, `Not a view: "${view}". Use [admin:|participant:|visitor:]/path[>>button name].`);
  return { view, role: role as keyof typeof nicknames, path, click };
}

test('screenshots for the UI review', async (t) => {
  const views = (JSON.parse(process.env.LANTERN_UI_VIEWS ?? '[]') as string[]).map(parse);
  assert.ok(views.length, 'No views given.');
  const { origin, installation, filesDir } = await startInstalledWebApp(t, password, { env: { LANTERN_COMPONENT_GALLERY: '1' } });
  await installation.sql(seed);
  await installation.sql(notifications);
  // Only now the address of the app is known, which a file link has to name.
  await installation.sql(`
    INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
    VALUES (2, 'sitzplan.pdf', gen_random_uuid(), 120000, 'application/pdf', sha256('c'), 1);
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
    SELECT 3, 1, gen_random_uuid(), v.body FROM (VALUES
      (1, '${origin}/files/1'),
      (2, 'Der Sitzplan: ${origin}/files/3'),
      (3, '${origin}/files/999')
    ) AS v(position, body) ORDER BY v.position;
  `);
  // The picture needs content for its preview; downloads check that the size matches the catalog.
  const picture = Buffer.alloc(482_000);
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64').copy(picture);
  writeFileSync(join(filesDir, 'content', await installation.sql("SELECT storage_key FROM files WHERE name = 'karte.png'")), picture);
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());

  const sessions = new Map<string, BrowserContext>();
  async function contextFor(role: keyof typeof nicknames) {
    let context = sessions.get(role);
    if (context) return context;
    context = await browser.newContext({ reducedMotion: 'reduce' });
    // tsx keeps function names with a helper that the browser does not know.
    await context.addInitScript('globalThis.__name = (value) => value;');
    const nickname = nicknames[role];
    if (nickname) {
      const response = await context.request.post(`${origin}/login`, {
        headers: { Origin: origin }, form: { nickname, password }, maxRedirects: 0,
      });
      assert.equal(response.status(), 303, `Sign-in as ${nickname} failed.`);
    }
    sessions.set(role, context);
    return context;
  }

  // Large downloads that are read all the time, so they stay under way while the pictures are taken.
  let downloading = false;
  const stopDownloads = new AbortController();
  t.after(() => stopDownloads.abort());
  async function startDownloads() {
    if (downloading) return;
    downloading = true;
    const key = await installation.sql("SELECT storage_key FROM files WHERE name = 'patch-1.2.zip'");
    writeFileSync(join(filesDir, 'content', key), '');
    // A sparse file: it has the size of the catalog entry without occupying the disk.
    truncateSync(join(filesDir, 'content', key), 19_812_345_678);
    for (const nickname of ['Tina', 'Tina', 'KaeptnKartoffelbrei_9000']) {
      const login = await fetch(`${origin}/login`, {
        method: 'POST', redirect: 'manual', headers: { Origin: origin }, body: new URLSearchParams({ nickname, password }),
      });
      const response = await fetch(`${origin}/files/1`, {
        headers: { Cookie: login.headers.getSetCookie()[0]!.split(';')[0]! }, signal: stopDownloads.signal,
      });
      assert.equal(response.status, 200, 'The download did not start.');
      void response.body!.pipeTo(new WritableStream()).catch(() => undefined);
    }
  }

  let older = false;
  async function addOlderAnnouncements() {
    if (older) return;
    older = true;
    await installation.sql(`INSERT INTO announcements (author_id, title, body, created_at)
      SELECT 1, 'Hinweis ' || n, 'Bitte die Fluchtwege freihalten und Taschen unter die Tische stellen.',
             CURRENT_TIMESTAMP - make_interval(days => 1, hours => n)
      FROM generate_series(1, 25) AS n`);
  }

  // Something arriving for `role` while its page is open.
  async function arrive(what: string, role: keyof typeof nicknames) {
    if (what === 'announcement') {
      const response = await (await contextFor('admin')).request.post(`${origin}/announcements/create`, {
        headers: { Origin: origin }, form: { title: 'Pizzabestellung schließt um 18 Uhr', body: 'Zettel liegen an der Theke.' },
      });
      assert.equal(response.status(), 200, 'Publishing failed.');
      return;
    }
    const sender = what.replace(/^message /, '');
    const context = await browser.newContext();
    const login = await context.request.post(`${origin}/login`, {
      headers: { Origin: origin }, form: { nickname: sender, password }, maxRedirects: 0,
    });
    assert.equal(login.status(), 303, `Sign-in as ${sender} failed.`);
    const cookie = (await context.cookies()).map(({ name, value }) => `${name}=${value}`).join('; ');
    await context.close();
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, forceNew: true });
    await once(socket as never, 'connect');
    const accountId = await installation.sql(`SELECT id FROM accounts WHERE nickname = '${nicknames[role]}'`);
    const answer = await socket.timeout(5_000).emitWithAck('chat:send', {
      chat: { kind: 'direct', accountId }, clientMessageId: randomUUID(),
      body: 'Kommst du gleich rüber? Wir brauchen noch jemanden für die zweite Runde.',
    });
    socket.disconnect();
    assert.equal(answer.ok, true, 'Sending failed.');
  }

  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const rows: string[] = [];
  for (const [index, { view, role, path, click }] of views.entries()) {
    const context = await contextFor(role);
    if (path === '/admin/files/downloads' || path === '/files/categories/1') await startDownloads();
    if (path === '/announcements?many') await addOlderAnnouncements();
    let taken = 0;
    for (const size of widths) {
      for (const { id: skin } of skins) {
        await installation.sql('DELETE FROM chat_read_states');
        const page = await context.newPage();
        await page.setViewportSize(size);
        // A click that opens the file selection uploads a small file, so the upload panel can be seen.
        page.on('filechooser', (chooser) => void chooser.setFiles({
          name: 'screenshot.png', mimeType: 'image/png', buffer: Buffer.alloc(48_000),
        }));
        const response = await page.goto(origin + path);
        await page.waitForLoadState('networkidle');
        // Setting the attribute covers signed-out visitors too, whose skin cannot be saved.
        await page.evaluate((id) => { document.documentElement.dataset.skin = id; }, skin);
        const cells = [view.replaceAll('|', '\\|'), role, skin, size.width, response!.status()];
        let missing: string | undefined;
        for (const name of click?.split('>>') ?? []) {
          if (name.startsWith('!')) {
            await arrive(name.slice(1), role);
            // The tab waits a moment for the others before it shows the toast.
            await page.waitForTimeout(400);
            continue;
          }
          if (name.startsWith('=')) {
            const field = page.getByLabel('CSV-Text');
            await interactive(page.getByRole('button', { name: 'CSV-Datei wählen' }));
            await field.fill(imports[name.slice(1)]!);
            continue;
          }
          if (name === '@print') {
            await page.emulateMedia({ media: 'print' });
            continue;
          }
          const hover = name.startsWith('~');
          const label = hover ? name.slice(1) : name;
          // An open modal dialog covers the page, which may have controls of the same name.
          const dialog = page.locator('dialog[open]');
          const scope = await dialog.count() ? dialog : page;
          const target = scope.getByRole('button', { name: label, exact: true }).or(scope.getByRole('link', { name: label, exact: true }))
            .or(scope.getByRole('combobox', { name: label, exact: true })).or(scope.getByRole('option', { name: label, exact: true }))
            .filter({ visible: true }).first();
          // A dialog may still be loading what the click asks for.
          await target.waitFor({ timeout: 3_000 }).catch(() => {});
          if (await target.count() === 0) {
            missing = name;
            break;
          }
          if (hover) await (await interactive(target)).hover();
          else await (await interactive(target)).click();
          await page.waitForLoadState('networkidle');
        }
        if (missing) {
          rows.push(`| – | ${cells.join(' | ')} | "${missing}" is not visible at this width |`);
          await page.close();
          continue;
        }
        await page.evaluate(() => document.fonts.ready);
        // Loading placeholders and late content appear after 300 ms.
        await page.waitForTimeout(500);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const slug = `${role}${path}${click ? `-${click}` : ''}`.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/-+$/, '');
        const file = `${index + 1}-${slug}-${skin}-${size.width}.png`;
        // Finishing the animations would run out the time of a toast.
        const animations = click?.includes('!') ? 'allow' : 'disabled';
        await page.screenshot({ path: folder + file, fullPage: !click, animations, caret: 'hide' });
        rows.push(`| ${file} | ${cells.join(' | ')} | ${overflow > 0 ? `${overflow} px horizontal overflow` : ''} |`);
        taken += 1;
        await page.close();
      }
    }
    assert.ok(taken, `"${click}" was not found on ${path} at any width.`);
  }
  writeFileSync(`${folder}index.md`, [
    '| File | View | Role | Skin | Width | Status | Note |', '| --- | --- | --- | --- | --- | --- | --- |', ...rows, '',
  ].join('\n'));
});
