import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { mainNavigation } from '../fixtures/navigation';
import { openSidebar, openAdminArea } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

// Both columns are visible, end inside the window, and the page itself does not scroll.
async function expectFilledWindow(page: Page) {
  const list = page.getByRole('region', { name: 'Chats' });
  const conversation = page.getByRole('region', { name: 'Gespräch' });
  assert.ok(await list.isVisible());
  assert.ok(await conversation.isVisible());
  const layout = await page.evaluate(() => ({
    chatBottom: document.querySelector('.chat')!.getBoundingClientRect().bottom,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  assert.ok(layout.chatBottom <= layout.innerHeight, `Chat ends at ${layout.chatBottom} px, window ${layout.innerHeight} px`);
  assert.ok(layout.scrollHeight <= layout.innerHeight, `Page scrolls (${layout.scrollHeight} > ${layout.innerHeight})`);
}

test('The chat is reachable through the navigation and opens "General", in both skins.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, skin)
    VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}', 'catppuccin-mocha'), ('Pixel', 'Paul', 'Pixel', '${hash}', 'cs16')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Tina', 'Passwort-Chat-1');
  const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
  assert.deepEqual(await navigation.getByRole('link').allInnerTexts(), mainNavigation);
  await Promise.all([page.waitForURL(`${origin}/chat`), navigation.getByRole('link', { name: 'Chat', exact: true }).click()]);

  assert.equal(await navigation.getByRole('link', { name: 'Chat', exact: true }).getAttribute('aria-current'), 'page');
  await page.waitForFunction(() => document.title === 'Allgemein – Leetnet');
  const list = page.getByRole('region', { name: 'Chats' });
  assert.equal(await page.getByRole('heading', { level: 1, name: 'Chat', exact: true }).count(), 1);
  assert.ok(await list.getByRole('heading', { level: 2, name: 'Chats' }).isVisible());
  assert.ok(await list.getByRole('searchbox', { name: 'Chats durchsuchen' }).isVisible());
  assert.ok(await list.getByRole('button', { name: 'Neuer Chat' }).isVisible());
  const general = list.getByRole('link', { name: 'Allgemein' });
  assert.equal(await general.getAttribute('aria-current'), 'page');
  const conversation = page.getByRole('region', { name: 'Gespräch' });
  // The live connection of the signed-in session comes up on its own; the conversation head shows it.
  await conversation.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
  assert.ok(await conversation.getByRole('heading', { level: 2, name: 'Allgemein' }).isVisible());
  await conversation.getByText('Noch keine Nachrichten. Schreib die erste!').waitFor();
  // The input field has the focus right after opening the chat.
  await page.waitForFunction(() => document.activeElement?.id === 'chat-message');
  await expectFilledWindow(page);

  // Narrow screens show the list first, without horizontal scrolling; the entry sits behind the menu button.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`${origin}/`);
  await openSidebar(page);
  await Promise.all([page.waitForURL(`${origin}/chat`), navigation.getByRole('link', { name: 'Chat', exact: true }).click()]);
  assert.ok(await list.isVisible());
  assert.equal(await page.getByRole('region', { name: 'Gespräch' }).count(), 0);
  const narrow = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  assert.ok(narrow[0]! <= narrow[1]!, `Chat scrolls horizontally at 390 px (${narrow[0]} > ${narrow[1]})`);
  // The entry opens the room as its own view, with a way back to the list.
  await general.click();
  await page.waitForURL(`${origin}/chat/rooms/*`);
  await page.waitForFunction(() => document.title === 'Allgemein – Leetnet');
  await conversation.getByRole('textbox', { name: 'Nachricht an #Allgemein' }).waitFor();
  assert.equal(await list.isVisible(), false);
  await conversation.getByRole('link', { name: 'Zurück' }).click();
  await page.waitForURL(`${origin}/chat`);
  await list.waitFor();

  // The same layout in the CS 1.6 skin.
  const pixel = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await signIn(pixel, origin, 'Pixel', 'Passwort-Chat-1');
  await Promise.all([
    pixel.waitForURL(`${origin}/chat`),
    pixel.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click(),
  ]);
  assert.equal(await pixel.locator('html').getAttribute('data-skin'), 'cs16');
  await expectFilledWindow(pixel);
});

test('Two windows write in "General" and see each other\'s messages without reloading.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}'), ('Pixel', 'Paul', 'Pixel', '${hash}')`);
  await sql(`INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
    SELECT a.id, r.id, gen_random_uuid(), 'Alt ' || n, CURRENT_TIMESTAMP - interval '1 hour' + n * interval '1 second'
    FROM accounts a, chat_rooms r, generate_series(1, 25) n WHERE a.nickname = 'Pixel' AND r.is_system`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  const open = async (nickname: string) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
    await signIn(page, origin, nickname, 'Passwort-Chat-1');
    await Promise.all([
      page.waitForURL(`${origin}/chat`),
      page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click(),
    ]);
    await page.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
    const log = page.getByRole('log', { name: 'Nachrichten in Allgemein' });
    await log.getByText('Alt 25', { exact: true }).waitFor();
    return { page, log, field: page.getByRole('textbox', { name: 'Nachricht an #Allgemein' }) };
  };
  const tina = await open('Tina');
  const pixel = await open('Pixel');
  // How far the reader is from the newest message.
  const distance = (page: Page) => page.getByRole('log').evaluate((log) => log.scrollHeight - log.scrollTop - log.clientHeight);

  assert.equal(await tina.log.getByText('Alt 5', { exact: true }).count(), 0);
  assert.ok(await distance(tina.page) <= 1);

  await tina.field.pressSequentially('Hallo Pixel, schau: http://lan.test/plan');
  await tina.field.press('Shift+Enter');
  await tina.field.pressSequentially('Bis gleich');
  await tina.field.press('Enter');
  await pixel.log.getByText('Bis gleich').waitFor();
  await tina.log.getByText('Wird gesendet …').waitFor({ state: 'detached' });
  assert.equal(await tina.log.getByText('Bis gleich').count(), 1);
  assert.equal(await tina.field.inputValue(), '');
  assert.equal(await tina.field.evaluate((field) => field === document.activeElement), true);
  const link = pixel.log.getByRole('link', { name: 'http://lan.test/plan' });
  assert.equal(await link.getAttribute('target'), '_blank');
  assert.ok(await pixel.log.getByText('Tina', { exact: true }).isVisible());

  // Reading older messages: new ones do not move the view, older ones keep the reading position.
  const oldest = tina.log.getByText('Alt 5', { exact: true });
  await tina.log.evaluate((log) => { log.scrollTop = 0; });
  await oldest.waitFor({ state: 'attached' });
  await tina.log.getByText('Beginn des Verlaufs').waitFor({ state: 'attached' });
  assert.equal(await tina.log.locator('li').count(), 26);
  // The first message of the former page stays near the top instead of the newly loaded ones.
  const position = await tina.log.getByText('Alt 7', { exact: true }).evaluate((element) => {
    const log = element.closest('[role="log"]')!;
    return element.getBoundingClientRect().top - log.getBoundingClientRect().top;
  });
  assert.ok(position >= 0 && position < 200, `Old 7 is ${position} px below the start`);

  await pixel.field.fill('Antwort von Pixel');
  await pixel.page.getByRole('button', { name: 'Senden' }).click();
  const jump = tina.page.getByRole('button', { name: '1 neue Nachricht · Zum Ende springen' });
  await jump.waitFor();
  assert.ok(await distance(tina.page) > 80);
  await jump.focus();
  await tina.page.keyboard.press('Enter');
  await jump.waitFor({ state: 'detached' });
  assert.ok(await distance(tina.page) <= 1);

  // A failed send stays visible and can be repeated; the message then appears once.
  await sql(`
    CREATE FUNCTION test_reject_message() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Storage failed.'; END $$;
    CREATE TRIGGER test_reject_message BEFORE INSERT ON chat_messages
      FOR EACH ROW EXECUTE FUNCTION test_reject_message();
  `);
  await tina.field.fill('Zweiter Anlauf');
  await tina.field.press('Enter');
  await tina.log.getByText('Nicht gesendet').waitFor();
  assert.equal(await pixel.log.getByText('Zweiter Anlauf').count(), 0);
  await sql('DROP TRIGGER test_reject_message ON chat_messages; DROP FUNCTION test_reject_message()');
  await tina.log.getByRole('button', { name: 'Erneut senden' }).press('Enter');
  await pixel.log.getByText('Zweiter Anlauf').waitFor();
  await tina.log.getByText('Nicht gesendet').waitFor({ state: 'detached' });
  assert.equal(await tina.log.getByText('Zweiter Anlauf').count(), 1);

  // An unknown room looks like a forbidden one; the list stays usable.
  const response = await tina.page.goto(`${origin}/chat/rooms/999999`);
  assert.equal(response?.status(), 404);
  await tina.page.getByText('Diesen Chat gibt es nicht oder du hast keinen Zugriff.').waitFor();
  await tina.page.getByRole('region', { name: 'Chats' }).getByRole('link', { name: 'Allgemein' }).click();
  await tina.log.getByText('Zweiter Anlauf').waitFor();
});

test('At the end of the history the chat keeps only the newest messages and loads older ones again on scrolling up.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}'), ('Pixel', 'Paul', 'Pixel', '${hash}')`);
  await sql(`INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
    SELECT a.id, r.id, gen_random_uuid(), 'Alt ' || n, CURRENT_TIMESTAMP - interval '1 hour' + n * interval '1 second'
    FROM accounts a, chat_rooms r, generate_series(1, 230) n WHERE a.nickname = 'Pixel' AND r.is_system`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
  await signIn(page, origin, 'Tina', 'Passwort-Chat-1');
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
  await page.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
  const log = page.getByRole('log', { name: 'Nachrichten in Allgemein' });
  const oldest = log.getByText('Alt 1', { exact: true });
  const loadAll = async () => {
    while (await oldest.count() === 0) {
      const shown = await log.locator('li').count();
      await log.evaluate((element) => { element.scrollTop = 0; });
      await page.waitForFunction((count) => document.querySelectorAll('[role="log"] li').length > count, shown);
    }
  };
  const toEnd = () => log.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  const shownCount = (count: number) =>
    page.waitForFunction((expected) => document.querySelectorAll('[role="log"] li').length === expected, count);

  await log.getByText('Alt 230', { exact: true }).waitFor();
  await loadAll();
  assert.equal(await log.locator('li').count(), 230);

  await toEnd();
  await shownCount(200);
  assert.equal(await log.getByText('Alt 31', { exact: true }).count(), 1);
  assert.equal(await log.getByText('Alt 30', { exact: true }).count(), 0);

  // What was dropped comes back, each message once.
  await loadAll();
  assert.equal(await log.locator('li').count(), 230);
  assert.equal(await log.getByText('Alt 30', { exact: true }).count(), 1);

  // A sent message is shown once, also after older ones left the page.
  await toEnd();
  await shownCount(200);
  const field = page.getByRole('textbox', { name: 'Nachricht an #Allgemein' });
  await field.fill('Frisch getippt');
  await field.press('Enter');
  await log.getByText('Wird gesendet …').waitFor({ state: 'detached' });
  await log.getByText('Frisch getippt').waitFor();
  assert.equal(await log.getByText('Frisch getippt').count(), 1);
  await shownCount(200);
});

test('"New chat" starts a conversation by keyboard that appears for the partner only with the first message.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, status)
    VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}', 'active'), ('Pixel', 'Paul', 'Pixel', '${hash}', 'active'),
           ('Weg', 'Willi', 'Weg', '${hash}', 'disabled')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  const open = async (nickname: string) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
    await signIn(page, origin, nickname, 'Passwort-Chat-1');
    await Promise.all([
      page.waitForURL(`${origin}/chat`),
      page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click(),
    ]);
    await page.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
    return page;
  };
  const tina = await open('Tina');
  const pixel = await open('Pixel');
  const focused = () => tina.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id);

  // By button: the search replaces the list, "Back" brings it back with the focus on the button.
  await tina.getByRole('button', { name: 'Neuer Chat' }).press('Enter');
  const search = tina.getByRole('combobox', { name: 'Personen suchen' });
  await search.waitFor();
  assert.equal(await focused(), 'chat-people-search');
  assert.equal(await tina.getByRole('link', { name: 'Allgemein' }).count(), 0);
  const options = tina.getByRole('listbox', { name: 'Personen' }).getByRole('option');
  await options.first().waitFor();
  // Active accounts except the own one, alphabetically by nickname.
  assert.deepEqual(await options.locator('.chat-entry-name').allInnerTexts(), ['Admin', 'Pixel']);
  assert.deepEqual(await options.locator('.chat-person-full').allInnerTexts(), ['Leetnet Admin', 'Paul Pixel']);
  await tina.getByRole('button', { name: 'Zurück' }).press('Enter');
  await tina.getByRole('link', { name: 'Allgemein' }).waitFor();
  assert.equal(await focused(), 'Neuer Chat');

  // By shortcut, filtering by the full name and choosing with the arrow keys.
  await tina.keyboard.press('Control+k');
  await search.waitFor();
  await options.nth(1).waitFor();
  await tina.keyboard.press('ArrowDown');
  assert.equal(await options.nth(1).getAttribute('aria-selected'), 'true');
  await tina.keyboard.press('ArrowUp');
  assert.equal(await options.nth(0).getAttribute('aria-selected'), 'true');
  await tina.keyboard.type('paul');
  assert.equal(await options.count(), 1);
  await Promise.all([tina.waitForURL(`${origin}/chat/direct/*`), tina.keyboard.press('Enter')]);
  const conversation = tina.getByRole('region', { name: 'Gespräch' });
  await conversation.getByText('Schreib Pixel die erste Nachricht.').waitFor();
  assert.ok(await conversation.getByRole('heading', { level: 2, name: 'Pixel' }).isVisible());
  assert.ok(await conversation.getByText('Paul Pixel').isVisible());
  assert.ok(await conversation.getByRole('status').filter({ hasText: /^Verbunden$/ }).isVisible());
  await tina.waitForFunction(() => document.activeElement?.id === 'chat-message');

  // The empty conversation is in neither list.
  const entry = (page: Page, name: string) => page.getByRole('region', { name: 'Chats' }).getByRole('link', { name });
  assert.equal(await entry(tina, 'Pixel').count(), 0);
  assert.equal(await entry(pixel, 'Tina').count(), 0);

  await tina.keyboard.type('Hallo Paul');
  await tina.keyboard.press('Enter');
  await entry(tina, 'Pixel').waitFor();
  assert.equal(await entry(tina, 'Pixel').getAttribute('aria-current'), 'page');
  // The partner sees it without reloading, and reads it there.
  await entry(pixel, 'Tina').waitFor();
  await Promise.all([pixel.waitForURL(`${origin}/chat/direct/*`), entry(pixel, 'Tina').press('Enter')]);
  const log = pixel.getByRole('log', { name: 'Nachrichten in Tina' });
  await log.getByText('Hallo Paul').waitFor();
  await pixel.getByRole('textbox', { name: 'Nachricht an @Tina' }).fill('Hallo Tina');
  await pixel.keyboard.press('Enter');
  await tina.getByRole('log', { name: 'Nachrichten in Pixel' }).getByText('Hallo Tina').waitFor();

  // Choosing the person again opens the existing conversation.
  await entry(tina, 'Allgemein').click();
  await tina.waitForURL(`${origin}/chat/rooms/*`);
  await tina.keyboard.press('Control+k');
  await options.nth(1).waitFor();
  await tina.keyboard.type('pix');
  await Promise.all([tina.waitForURL(`${origin}/chat/direct/*`), tina.keyboard.press('Enter')]);
  await tina.getByRole('log', { name: 'Nachrichten in Pixel' }).getByText('Hallo Paul').waitFor();
});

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
    await signIn(page, origin, nickname, 'Passwort-Chat-1');
    await Promise.all([
      page.waitForURL(`${origin}/chat`),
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
    await signIn(page, origin, nickname, 'Passwort-Chat-1');
    await Promise.all([
      page.waitForURL(`${origin}/chat`),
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
  await signIn(tina, origin, 'Tina', 'Passwort-Chat-1');
  const navigation = tina.getByRole('navigation', { name: 'Hauptnavigation' });
  await Promise.all([tina.waitForURL(`${origin}/chat`), navigation.getByRole('link', { name: 'Chat', exact: true }).click()]);
  const conversation = tina.getByRole('region', { name: 'Gespräch' });
  await conversation.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
  await tina.getByRole('textbox', { name: 'Nachricht an #Allgemein' }).fill('Bin noch da');

  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, origin, 'Admin', 'Admin-Test-123');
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

  // Narrow screens show only the list after "Back"; it says so too.
  await tina.setViewportSize({ width: 390, height: 800 });
  const list = tina.getByRole('region', { name: 'Chats' });
  await list.getByRole('status').filter({ hasText: 'Abgemeldet – bitte neu anmelden' }).waitFor();
  await Promise.all([tina.waitForURL('**/?login=required&next=%2Fchat#login'), list.getByRole('link', { name: 'Anmelden' }).press('Enter')]);
  await tina.setViewportSize({ width: 1280, height: 800 });
  await tina.getByText('Melde dich an, um fortzufahren.').waitFor();
  await tina.getByLabel('Nickname').fill('Tina');
  await tina.getByLabel('Passwort').fill(newPassword);
  await Promise.all([tina.waitForURL(`${origin}/chat`), tina.getByLabel('Passwort').press('Enter')]);
  await conversation.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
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
  await signIn(page, origin, 'Tina', 'Passwort-Chat-1');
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
  await signIn(page, origin, 'Tina', 'Passwort-Chat-1');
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
