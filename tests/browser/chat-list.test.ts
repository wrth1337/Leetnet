import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { openAdminArea } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSession } from '../fixtures/session';

test('A new message moves its chat to the top of the list, and the search finds it.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}'), ('Pixel', 'Paul', 'Pixel', '${hash}')`);
  // An old conversation below the newer room.
  await sql(`
    WITH pair AS (SELECT min(id) AS low, max(id) AS high FROM accounts WHERE nickname IN ('Tina', 'Pixel')),
    created AS (INSERT INTO direct_conversations (first_account_id, second_account_id)
                SELECT low, high FROM pair RETURNING id)
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
    SELECT a.id, created.id, gen_random_uuid(), 'Von damals', '2025-06-01T12:00:00Z' FROM accounts a, created
    WHERE a.nickname = 'Pixel';
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
    SELECT a.id, r.id, gen_random_uuid(), 'Moin zusammen' FROM accounts a, chat_rooms r
    WHERE a.nickname = 'Pixel' AND r.is_system`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  const open = async (nickname: string) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
    await openSession(page, origin, nickname, 'Passwort-Chat-1');
    await Promise.all([
      page.waitForURL(`${origin}/chat/rooms/*`),
      page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click(),
    ]);
    await page.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
    return page;
  };
  const tina = await open('Tina');
  const pixel = await open('Pixel');
  const list = (page: Page) => page.getByRole('region', { name: 'Chats' });
  const names = (page: Page) => list(page).locator('.chat-entry-name').allInnerTexts();
  const previews = (page: Page) => list(page).locator('.chat-entry-preview').allInnerTexts();

  assert.deepEqual(await names(tina), ['Allgemein', 'Pixel']);
  assert.deepEqual(await previews(tina), ['Pixel: Moin zusammen', 'Von damals']);
  assert.equal(await list(tina).locator('time').nth(1).innerText(), '01.06.25');

  await list(pixel).getByRole('link', { name: 'Von damals' }).click();
  await pixel.getByRole('textbox', { name: 'Nachricht an @Tina' }).fill('Bist du wach?');
  await pixel.keyboard.press('Enter');
  await list(tina).getByText('Bist du wach?').waitFor();
  assert.deepEqual(await names(tina), ['Pixel', 'Allgemein']);
  assert.deepEqual(await previews(tina), ['Bist du wach?', 'Pixel: Moin zusammen']);
  assert.match(await list(tina).locator('time').first().innerText(), /^\d\d:\d\d$/);
  assert.deepEqual(await previews(pixel), ['Du: Bist du wach?', 'Du: Moin zusammen']);

  // Searching by the partner's full name, by keyboard.
  const search = list(tina).getByRole('searchbox', { name: 'Chats durchsuchen' });
  await search.focus();
  await tina.keyboard.type('paul pix');
  assert.deepEqual(await names(tina), ['Pixel']);
  await tina.keyboard.press('Escape');
  assert.equal(await search.inputValue(), '');
  assert.deepEqual(await names(tina), ['Pixel', 'Allgemein']);
  await tina.keyboard.type('gibtsnicht');
  await list(tina).getByText('Keine Chats zu „gibtsnicht“ gefunden.').waitFor();
  assert.deepEqual(await names(tina), []);
});

test('A favorite set by keyboard stays on top, applies to all windows of the account and only to this one.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}'), ('Pixel', 'Paul', 'Pixel', '${hash}');
    INSERT INTO chat_rooms (name, created_at) VALUES ('Zelt', '2025-01-01Z')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  // Zelt is readable for admins only, so both accounts get access through a group.
  await sql(`INSERT INTO groups (name) VALUES ('Camp');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname IN ('Tina', 'Pixel') AND g.name = 'Camp';
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'write' FROM chat_rooms r, groups g WHERE r.name = 'Zelt' AND g.name = 'Camp'`);

  const open = async (nickname: string) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
    await openSession(page, origin, nickname, 'Passwort-Chat-1');
    await Promise.all([
      page.waitForURL(`${origin}/chat/rooms/*`),
      page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click(),
    ]);
    await page.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
    return page;
  };
  const tina = await open('Tina');
  const secondWindow = await open('Tina');
  const pixel = await open('Pixel');
  const list = (page: Page) => page.getByRole('region', { name: 'Chats' });
  const favorites = (page: Page) => list(page).getByRole('list', { name: 'Favoriten' });
  const favoritesTitle = (page: Page) => list(page).getByRole('heading', { name: 'Favoriten' });
  const item = (page: Page, name: string) => list(page).getByRole('listitem').filter({ hasText: name });
  const headStar = (page: Page) => page.getByRole('region', { name: 'Gespräch' }).locator('.chat-star button');

  assert.equal(await favoritesTitle(tina).count(), 0);
  assert.equal(await list(tina).getByRole('heading', { name: 'Alle Chats' }).count(), 0);

  // The star follows its entry in the keyboard order and keeps the focus when the entry moves up.
  await item(tina, 'Zelt').getByRole('link').focus();
  await tina.keyboard.press('Tab');
  const star = item(tina, 'Zelt').locator('.chat-star button');
  assert.equal(await star.getAttribute('aria-label'), 'Zu Favoriten hinzufügen');
  assert.equal(await star.getAttribute('aria-pressed'), 'false');
  await tina.keyboard.press('Enter');
  await favorites(tina).getByRole('link', { name: 'Zelt' }).waitFor();
  assert.equal(await star.getAttribute('aria-pressed'), 'true');
  assert.equal(await star.getAttribute('aria-label'), 'Aus Favoriten entfernen');
  await tina.waitForFunction(() => document.activeElement?.getAttribute('aria-pressed') === 'true');
  assert.ok(await list(tina).getByRole('heading', { name: 'Alle Chats' }).isVisible());

  // The other window of the account follows without reloading, the other account does not.
  await favorites(secondWindow).getByRole('link', { name: 'Zelt' }).waitFor();
  assert.equal(await favoritesTitle(pixel).count(), 0);

  await tina.reload();
  await favorites(tina).getByRole('link', { name: 'Zelt' }).waitFor();
  assert.equal(await favorites(tina).getByRole('link').count(), 1);
  await pixel.reload();
  await item(pixel, 'Zelt').waitFor();
  assert.equal(await favoritesTitle(pixel).count(), 0);

  // The head of the open conversation shows the same star.
  await favorites(tina).getByRole('link', { name: 'Zelt' }).click();
  await tina.waitForURL(`${origin}/chat/rooms/*`);
  await tina.getByRole('heading', { level: 2, name: 'Zelt' }).waitFor();
  assert.equal(await headStar(tina).getAttribute('aria-pressed'), 'true');
  await headStar(tina).focus();
  await tina.keyboard.press('Space');
  await favoritesTitle(tina).waitFor({ state: 'detached' });
  await favoritesTitle(secondWindow).waitFor({ state: 'detached' });
  assert.equal(await headStar(tina).getAttribute('aria-pressed'), 'false');

  // A new conversation has no star until its first message lists it.
  await list(tina).getByRole('button', { name: 'Neuer Chat' }).click();
  await tina.getByRole('option').filter({ hasText: 'Pixel' }).click();
  await tina.getByRole('heading', { level: 2, name: 'Pixel' }).waitFor();
  assert.equal(await headStar(tina).count(), 0);
  await tina.getByRole('textbox', { name: 'Nachricht an @Pixel' }).fill('Hallo');
  await tina.keyboard.press('Enter');
  await headStar(tina).click();
  await favorites(tina).getByRole('link', { name: 'Pixel' }).waitFor();

  // A failed save says so and changes nothing.
  await tina.route('**/favorite', (route) => route.fulfill({ status: 500 }));
  await headStar(tina).click();
  await tina.getByRole('alert').filter({ hasText: 'Der Favorit konnte nicht gespeichert werden.' }).waitFor();
  assert.equal(await headStar(tina).getAttribute('aria-pressed'), 'true');
});

test('A signed-out visitor opening the chat ends up at the sign-in.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(`${origin}/chat`);
  await page.waitForURL(`${origin}/?login=required&next=%2Fchat#login`);
  assert.ok(await page.getByLabel('Nickname').isVisible());
  // Signed-out visitors get no chat entry.
  assert.deepEqual(await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link').allInnerTexts(), ['Startseite']);
});

test('After a password reset the open chat shows the sign-out and signing in again leads back.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  const tina = await (await browser.newContext()).newPage();
  await openSession(tina, origin, 'Tina', 'Passwort-Chat-1');
  const navigation = tina.getByRole('navigation', { name: 'Hauptnavigation' });
  await Promise.all([tina.waitForURL(`${origin}/chat/rooms/*`), navigation.getByRole('link', { name: 'Chat', exact: true }).click()]);
  const conversation = tina.getByRole('region', { name: 'Gespräch' });
  await conversation.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
  await tina.getByRole('textbox', { name: 'Nachricht an #Allgemein' }).fill('Bin noch da');

  // A second tab on a narrow screen, where /chat shows only the list.
  const phone = await tina.context().newPage();
  await phone.setViewportSize({ width: 390, height: 800 });
  await phone.goto(`${origin}/chat`);
  const list = phone.getByRole('region', { name: 'Chats' });
  await list.waitFor();

  const admin = await (await browser.newContext()).newPage();
  await openSession(admin, origin, 'Admin', 'Admin-Test-123');
  await Promise.all([admin.waitForURL('**/admin/settings'), openAdminArea(admin)]);
  await Promise.all([
    admin.waitForURL('**/admin/participants'),
    admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).click(),
  ]);
  await admin.getByRole('list', { name: 'Teilnehmerkonten' }).getByRole('link', { name: /@Tina/ }).click();
  await admin.getByRole('button', { name: 'Passwort neu setzen', exact: true }).click();
  const dialog = admin.getByRole('dialog', { name: 'Passwort neu setzen' });
  await dialog.getByRole('button', { name: 'Neues Passwort erzeugen' }).click();
  const newPassword = await dialog.locator('dd code').innerText();

  // The open chat says so without being touched; the typed text stays.
  await conversation.getByRole('status').filter({ hasText: 'Abgemeldet – bitte neu anmelden' }).waitFor();
  await tina.getByRole('status').filter({ hasText: 'Du bist abgemeldet.' }).waitFor();
  assert.ok(await tina.getByRole('button', { name: 'Senden' }).isDisabled());
  assert.equal(await tina.getByRole('textbox', { name: 'Nachricht an #Allgemein' }).inputValue(), 'Bin noch da');

  // The list on the narrow screen says so too.
  await list.getByRole('status').filter({ hasText: 'Abgemeldet – bitte neu anmelden' }).waitFor();
  await Promise.all([phone.waitForURL('**/?login=required&next=%2Fchat#login'), list.getByRole('link', { name: 'Anmelden' }).press('Enter')]);
  await phone.setViewportSize({ width: 1280, height: 800 });
  await phone.getByText('Melde dich an, um fortzufahren.').waitFor();
  await phone.getByLabel('Nickname').fill('Tina');
  await phone.getByLabel('Passwort').fill(newPassword);
  await Promise.all([phone.waitForURL(`${origin}/chat/rooms/*`), phone.getByLabel('Passwort').press('Enter')]);
  await phone.getByRole('region', { name: 'Gespräch' }).getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
});

test('A name in RTL script is isolated, and only admin accounts carry the "Admin" mark.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}'), ('שלום', 'Schalom', 'Gast', '${hash}')`);
  await sql(`INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
    SELECT a.id, r.id, gen_random_uuid(), 'Hallo von ' || a.nickname FROM accounts a, chat_rooms r
    WHERE r.is_system AND a.nickname IN ('Admin', 'שלום') ORDER BY a.id`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
  await openSession(page, origin, 'Tina', 'Passwort-Chat-1');
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
  const log = page.getByRole('log', { name: 'Nachrichten in Allgemein' });
  await log.getByText('Hallo von Admin', { exact: true }).waitFor();

  const sender = (name: string) => log.locator('.chat-sender').filter({ has: page.getByRole('link', { name }) });
  assert.equal(await sender('שלום').locator('bdi').innerText(), 'שלום');
  const isolation = await sender('שלום').getByRole('link').evaluate((link) => getComputedStyle(link).unicodeBidi);
  assert.equal(isolation, 'isolate');
  assert.equal(await sender('שלום').locator('.badge').count(), 0);
  assert.equal(await sender('Admin').locator('.badge').innerText(), 'Admin');

  await page.getByRole('button', { name: 'Neuer Chat' }).click();
  const options = page.getByRole('listbox', { name: 'Personen' }).getByRole('option');
  await options.first().waitFor();
  assert.equal(await options.filter({ hasText: 'Leetnet Admin' }).locator('.badge').innerText(), 'Admin');
  assert.equal(await options.filter({ hasText: 'Schalom Gast' }).locator('.badge').count(), 0);
});

test('Messages are rows: following ones are grouped, admins are named in red, and the strip counts what arrives below.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}'), ('Pixel', 'Paul', 'Pixel', '${hash}')`);
  // Pixel writes twice within five minutes and once later, then the admin and Tina; all yesterday around noon, so
  // the test does not depend on the time of day.
  await sql(`INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
    SELECT a.id, r.id, gen_random_uuid(), v.body,
      (date_trunc('day', now() AT TIME ZONE 'Europe/Berlin') - interval '12 hours' - v.minutes * interval '1 minute')
        AT TIME ZONE 'Europe/Berlin'
    FROM (VALUES ('Pixel', 'Erste', 12), ('Pixel', 'Zweite', 11), ('Pixel', 'Später', 4), ('Admin', 'Durchsage', 3), ('Tina', 'Eigene', 2))
      AS v (nickname, body, minutes)
    JOIN accounts a ON a.nickname = v.nickname CROSS JOIN chat_rooms r WHERE r.is_system`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openSession(page, origin, 'Tina', 'Passwort-Chat-1');
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
  const log = page.getByRole('log', { name: 'Nachrichten in Allgemein' });
  await log.getByText('Eigene', { exact: true }).waitFor();

  const row = (body: string) => log.locator('.chat-message').filter({ has: page.getByText(body, { exact: true }) });
  const senders = async (body: string) => row(body).locator('.chat-sender').count();
  assert.deepEqual(await Promise.all(['Erste', 'Zweite', 'Später', 'Durchsage', 'Eigene'].map(senders)), [1, 0, 1, 1, 1]);
  // Own messages start at the same place as those of others.
  const left = (body: string) => row(body).locator('.chat-message-body').evaluate((element) => element.getBoundingClientRect().left);
  assert.equal(await left('Eigene'), await left('Erste'));
  assert.match(await row('Erste').locator('.chat-sender time').innerText(), /^Gestern, 11:\d{2}$/);

  // The time of a following message shows on hover.
  const time = row('Zweite').locator('.chat-message-gutter-time');
  const opacity = () => time.evaluate((element) => getComputedStyle(element).opacity);
  assert.equal(await opacity(), '0');
  await row('Zweite').hover();
  assert.equal(await opacity(), '1');

  // Admins are named in the red of their badge, everybody else in the text colour.
  const colorOf = (body: string) => row(body).locator('.chat-sender .person-link').evaluate((element) => getComputedStyle(element).color);
  const badge = await row('Durchsage').locator('.badge').evaluate((element) => getComputedStyle(element).color);
  assert.equal(await colorOf('Durchsage'), badge);
  assert.notEqual(await colorOf('Erste'), badge);
  assert.equal(await colorOf('Erste'), await row('Erste').locator('.chat-message-body').evaluate((element) => getComputedStyle(element).color));
  assert.equal(await page.getByRole('textbox', { name: 'Nachricht an #Allgemein' }).getAttribute('placeholder'), 'Nachricht an #Allgemein');
});
