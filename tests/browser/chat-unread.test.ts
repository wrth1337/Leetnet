import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { cuttableConnection } from '../fixtures/live-connection';
import { launchChromium } from '../fixtures/browser';
import { io } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSession } from '../fixtures/session';

const password = 'Passwort-Neu-1';

async function signIn(page: Page, origin: string, nickname: string, secret = password) {
  await openSession(page, origin, nickname, secret);
}

// A hidden tab reports so; Playwright keeps every page visible.
const setVisibility = (page: Page, state: 'visible' | 'hidden') => page.evaluate((value) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);

test('Unread in chat: counter, divider and reading on scrolling to it, in two windows of one account.', async (t) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}');
    INSERT INTO groups (name) VALUES ('Spieler');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname IN ('Anna', 'Ben') AND g.name = 'Spieler';
    INSERT INTO chat_rooms (name) VALUES ('Turniere'), ('Marktplatz'), ('Küche');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'write' FROM chat_rooms r, groups g WHERE r.name IN ('Turniere', 'Marktplatz', 'Küche') AND g.name = 'Spieler';
  `);
  const idOf = (table: string, column: string, value: string) => sql(`SELECT id FROM ${table} WHERE ${column} = '${value}'`);
  const anna = await idOf('accounts', 'nickname', 'Anna');
  const ben = await idOf('accounts', 'nickname', 'Ben');
  const turniere = await idOf('chat_rooms', 'name', 'Turniere');
  const markt = await idOf('chat_rooms', 'name', 'Marktplatz');
  const kueche = await idOf('chat_rooms', 'name', 'Küche');
  const spieler = await idOf('groups', 'name', 'Spieler');
  // More new messages in "Marktplatz" than fit into the window.
  await sql(`
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
    SELECT ${ben}, ${markt}, gen_random_uuid(), 'Angebot ' || n, clock_timestamp()
    FROM generate_series(1, 30) AS n ORDER BY n`);

  const Cookie = (await login('Ben', password)).headers.getSetCookie()[0]!.split(';')[0]!;
  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie, Origin: origin }, reconnection: false, forceNew: true });
  t.after(() => socket.disconnect());
  await once(socket as never, 'connect');
  const send = async (chat: { kind: 'room'; id: string } | { kind: 'direct'; accountId: string }, body: string) =>
    assert.equal((await socket.timeout(5_000).emitWithAck('chat:send', { chat, clientMessageId: randomUUID(), body })).ok, true);

  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 700 } });
  // tsx keeps function names with a helper that the browser does not know.
  await context.addInitScript('globalThis.__name = (value) => value;');
  const first = await context.newPage();
  await signIn(first, origin, 'Anna');
  const second = await context.newPage();
  // The second window's live connection runs through here, so the test can cut it.
  const connection = await cuttableConnection(second);
  await second.goto(`${origin}/account`);

  const navigation = (page: Page) => page.getByRole('navigation', { name: 'Hauptnavigation' });
  const chatLink = (page: Page, unread: number) => navigation(page)
    .getByRole('link', { name: unread ? `Chat ${unread} ungelesen` : 'Chat', exact: true });
  const list = (page: Page) => page.getByRole('region', { name: 'Chats' });
  // The entry of a chat with this many unread messages.
  const entry = (page: Page, name: string, unread: number) => list(page).getByRole('link', {
    name: unread ? new RegExp(`^(Gerade online )?${name}.*(?<!\\d)${unread} ungelesen$`) : new RegExp(`^(Gerade online )?${name}(?!.*ungelesen)`),
  });
  const bell = (page: Page) => page.getByRole('button', { name: /^Benachrichtigungen/ });
  const conversation = (page: Page) => page.getByRole('region', { name: 'Gespräch' });
  const divider = (page: Page) => conversation(page).getByText('Neue Nachrichten', { exact: true }).and(page.locator('p'));

  // The window title counts chats with something unread, not their messages.
  const titleCount = (page: Page, count: number) => page.waitForFunction((value) =>
    value ? document.title.startsWith(`(${value}) `) : !/^\(\d+\)/.test(document.title), count);

  // The sum sits at "Chat" on every page; the chat is entered from there.
  await titleCount(first, 1);
  await chatLink(first, 30).waitFor();
  await Promise.all([first.waitForURL(`${origin}/chat/rooms/*`), chatLink(first, 30).click()]);
  await entry(first, 'Marktplatz', 30).waitFor();
  await Promise.all([second.waitForURL(`${origin}/chat/rooms/*`), chatLink(second, 30).click()]);

  // A room message raises the counter at its room and leaves the bell alone.
  await send({ kind: 'room', id: turniere }, 'Finale um acht');
  for (const page of [first, second]) {
    await entry(page, 'Turniere', 1).waitFor();
    await chatLink(page, 31).waitFor();
    assert.equal(await bell(page).getAttribute('aria-label'), 'Benachrichtigungen');
    await titleCount(page, 2);
  }
  const counter = entry(first, 'Turniere', 1).locator('.unread-count');
  assert.ok(await counter.evaluate((element) => element.classList.contains('unread-count-neutral')));

  // Opening the room empties both windows; the divider stands before the new message and stays.
  await entry(first, 'Turniere', 1).click();
  await first.waitForURL(`${origin}/chat/rooms/${turniere}`);
  await divider(first).waitFor();
  for (const page of [first, second]) {
    await entry(page, 'Turniere', 0).waitFor();
    await chatLink(page, 30).waitFor();
    await titleCount(page, 1);
  }
  assert.ok(await divider(first).isVisible());

  // The window that shows the room counts and reads by itself: no counter ever appears there, and nothing is loaded
  // again. The other one, in another area, follows.
  await second.goto(`${origin}/account`);
  await chatLink(second, 30).waitFor();
  let loads = 0;
  let reports = 0;
  first.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname === '/chat/unread') loads += 1;
    if (pathname === '/notifications/read') reports += 1;
  });
  // The bell lists nothing of this room, so the other window does not load it when the room is read.
  let bellLoads = 0;
  const countBell = (request: { url: () => string }) => {
    if (new URL(request.url()).pathname === '/notifications') bellLoads += 1;
  };
  second.on('request', countBell);
  await first.evaluate((address) => {
    const watched = window as typeof window & { flashed?: boolean };
    new MutationObserver(() => {
      if (document.querySelector(`a.chat-entry[href="${address}"] .unread-count`)) watched.flashed = true;
    }).observe(document.body, { subtree: true, childList: true });
  }, `/chat/rooms/${turniere}`);
  for (const round of [1, 2, 3]) await send({ kind: 'room', id: turniere }, `Runde ${round}`);
  await conversation(first).getByText('Runde 3').waitFor();
  // Longer than the delay the counters are applied with, and than a read report takes.
  await first.waitForTimeout(800);
  await chatLink(first, 30).waitFor();
  await chatLink(second, 30).waitFor();
  assert.equal(await first.evaluate(() => (window as typeof window & { flashed?: boolean }).flashed ?? false), false);
  // A room neither window shows counts in both.
  await send({ kind: 'room', id: kueche }, 'Pizza ist da');
  await chatLink(first, 31).waitFor();
  await chatLink(second, 31).waitFor();
  assert.equal(loads, 0);
  // Three messages in one go are reported at most twice, the second time only with the newest one.
  await first.waitForTimeout(2_500);
  assert.ok(reports >= 1 && reports <= 2, `${reports} read reports`);
  assert.equal(bellLoads, 0);
  second.off('request', countBell);
  assert.equal(await sql(`
    SELECT m.body FROM chat_read_states s JOIN chat_messages m ON m.id = s.last_read_message_id
    WHERE s.account_id = ${anna} AND s.room_id = ${turniere}`), 'Runde 3');

  // What is sent while a window has no connection is loaded once it is back.
  await connection.cut();
  await send({ kind: 'room', id: kueche }, 'Und Nachtisch');
  await chatLink(first, 32).waitFor();
  assert.equal(await chatLink(second, 31).count(), 1);
  connection.restore();
  await chatLink(second, 32).waitFor();

  // Reading it in one window lowers the counter in the other.
  // "General" by its address: /chat would lead to the room the other window opened last.
  await second.goto(`${origin}/chat/rooms/${await sql('SELECT id FROM chat_rooms WHERE is_system')}`);
  await entry(second, 'Küche', 2).waitFor();
  await entry(first, 'Küche', 2).click();
  await chatLink(second, 30).waitFor();
  await chatLink(first, 30).waitFor();
  await entry(first, 'Turniere', 0).click();
  await first.waitForURL(`${origin}/chat/rooms/${turniere}`);

  // A read report that fails does not leave the counter lowered; the next one that works catches up.
  await first.route('**/notifications/read', (route) => route.fulfill({ status: 500 }));
  const refused = first.waitForResponse('**/notifications/read');
  await send({ kind: 'room', id: turniere }, 'Nicht gespeichert');
  await conversation(first).getByText('Nicht gespeichert').waitFor();
  await refused;
  await entry(first, 'Turniere', 1).waitFor();
  await first.unroute('**/notifications/read');
  await send({ kind: 'room', id: turniere }, 'Wieder gespeichert');
  for (const page of [first, second]) await entry(page, 'Turniere', 0).waitFor();

  // A direct message counts in the list, the sum and the bell, in the accent colour.
  await send({ kind: 'direct', accountId: anna }, 'Bist du da?');
  await entry(second, 'Ben', 1).waitFor();
  await chatLink(second, 31).waitFor();
  assert.ok(await entry(second, 'Ben', 1).locator('.unread-count').evaluate((element) => element.classList.contains('unread-count-accent')));
  await second.getByRole('button', { name: 'Benachrichtigungen, 1 neu', exact: true }).waitFor();
  // The direct chat is in the bell too and still counts once.
  await titleCount(second, 2);

  // While the tab is in the background, an arriving message stays unread, with the divider before it.
  await setVisibility(second, 'hidden');
  await entry(second, 'Ben', 1).click();
  await second.waitForURL(`${origin}/chat/direct/${ben}`);
  await conversation(second).getByText('Bist du da?').waitFor();
  await send({ kind: 'direct', accountId: anna }, 'Hallo?');
  await entry(second, 'Ben', 2).waitFor();
  await second.waitForTimeout(300);
  await entry(second, 'Ben', 2).waitFor();
  await setVisibility(second, 'visible');
  await entry(second, 'Ben', 0).waitFor();
  await entry(first, 'Ben', 0).waitFor();
  await second.getByRole('button', { name: 'Benachrichtigungen', exact: true }).waitFor();
  await titleCount(second, 1);

  // A longer backlog opens at its first message, and only what has been scrolled to is read.
  await entry(first, 'Marktplatz', 30).click();
  await first.waitForURL(`${origin}/chat/rooms/${markt}`);
  await divider(first).waitFor();
  const log = conversation(first).getByRole('log');
  await first.waitForFunction(() => {
    const top = document.querySelector('.chat-unread-divider')!.getBoundingClientRect().top;
    return Math.abs(top - document.querySelector('.chat-log')!.getBoundingClientRect().top) < 40;
  });
  // Only the messages in view are read: some of them are left.
  await first.waitForFunction((address) => {
    const text = document.querySelector(`a.chat-entry[href="${address}"] .unread-count .visually-hidden`)?.textContent ?? '';
    const left = parseInt(text, 10);
    return left > 0 && left < 30;
  }, `/chat/rooms/${markt}`);
  await log.focus();
  await first.keyboard.press('End');
  for (const page of [first, second]) {
    await entry(page, 'Marktplatz', 0).waitFor();
    await chatLink(page, 0).waitFor();
  }
  assert.ok(await divider(first).count());

  // Leaving the conversation drops the divider.
  await entry(first, 'Turniere', 0).click();
  await first.waitForURL(`${origin}/chat/rooms/${turniere}`);
  await conversation(first).getByText('Finale um acht').waitFor();
  assert.equal(await divider(first).count(), 0);

  // The same for what arrives in the open conversation while its tab is in the background.
  await setVisibility(first, 'hidden');
  await send({ kind: 'room', id: turniere }, 'Pause bis neun');
  await divider(first).waitFor();
  await entry(first, 'Turniere', 1).waitFor();
  await setVisibility(first, 'visible');
  await entry(first, 'Turniere', 0).waitFor();
  assert.ok(await divider(first).isVisible());

  // Narrow, /chat shows only the list: the room behind it stays unread.
  await first.setViewportSize({ width: 390, height: 800 });
  await first.goto(`${origin}/chat`);
  await list(first).waitFor();
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  await send({ kind: 'room', id: general }, 'Frühstück ist da');
  await entry(first, 'Allgemein', 1).waitFor();
  await first.waitForTimeout(300);
  await entry(first, 'Allgemein', 1).waitFor();
  // Wide, /chat leads on to a room; opening "General" there reads it.
  await first.setViewportSize({ width: 1280, height: 700 });
  await first.waitForURL(`${origin}/chat/rooms/*`);
  await entry(first, 'Allgemein', 1).click();
  await entry(first, 'Allgemein', 0).waitFor();

  // A revoked room disappears together with its counter.
  await send({ kind: 'room', id: turniere }, 'Nur für Spieler');
  await second.goto(`${origin}/chat/direct/${ben}`);
  await first.goto(`${origin}/account`);
  await entry(second, 'Turniere', 1).waitFor();
  await chatLink(first, 1).waitFor();
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await signIn(admin, origin, 'Admin', 'Admin-Test-123');
  const adminCookie = (await adminContext.cookies()).map(({ name, value }) => `${name}=${value}`).join('; ');
  const form = new FormData();
  form.set('intent', 'remove-member');
  form.set('accountId', anna);
  const revoked = await request(`/admin/api/groups/${spieler}`, { method: 'POST', headers: { Cookie: adminCookie, Origin: origin }, body: form });
  assert.equal(revoked.status, 200);
  await list(second).getByRole('link', { name: /^Turniere/ }).waitFor({ state: 'detached' });
  await chatLink(second, 0).waitFor();
  await chatLink(first, 0).waitFor();
});
