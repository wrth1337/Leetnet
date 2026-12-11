import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openUserMenuEntry } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const isFocused = (locator: Locator) => locator.evaluate((element) => element === document.activeElement);
const radiusOf = (locator: Locator) => locator.evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius));
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;
const fitsWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

test('Glocke: Das leere Benachrichtigungspanel öffnet sich per Tastatur aus der Seitenleiste, breit und schmal, in beiden Skins.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Zwei-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, skin)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${hash}', 'cs16')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

  const bell = page.getByRole('button', { name: 'Benachrichtigungen', exact: true });
  // "Mein Konto" has a card of the same name, so the panel is told apart by its class.
  const panel = page.getByRole('region', { name: 'Benachrichtigungen' }).and(page.locator('.notification-panel'));

  // Signed out there is nothing to notify about.
  await page.goto(origin);
  await page.getByRole('button', { name: 'Anmelden' }).waitFor();
  assert.equal(await bell.count(), 0);

  // The bell follows the LAN name in the tab order.
  await signIn(page, origin, 'Admin', 'Admin-Test-123');
  await interactive(bell);
  assert.equal(await page.locator('.sidebar-actions').getByRole('button').count(), 1);
  assert.equal(await panel.count(), 0);
  await page.locator('.site-brand').focus();
  await page.keyboard.press('Tab');
  assert.ok(await isFocused(bell), 'the bell does not follow the LAN name');

  // Enter opens the empty panel below the bell, over sidebar and content; the focus stays on the bell.
  await page.keyboard.press('Enter');
  assert.equal(await bell.getAttribute('aria-expanded'), 'true');
  await panel.waitFor();
  assert.ok(await isFocused(bell));
  assert.equal(await panel.getByRole('heading', { level: 2 }).innerText(), 'Benachrichtigungen');
  await panel.getByText('Alles gelesen').waitFor();
  assert.match(await panel.innerText(), /Alles gelesen\s+Neue Direktnachrichten, Ankündigungen und Einladungen erscheinen hier\./);
  assert.equal(await panel.getByRole('button', { name: 'Alle als gelesen' }).count(), 0);
  const [opened, opener] = [await boxOf(panel), await boxOf(bell)];
  assert.ok(opened.y >= opener.y + opener.height, 'the panel covers the bell');
  assert.ok(opened.x + opened.width > 300, 'the panel does not reach over the content');
  const onTop = await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('.notification-panel')),
    { x: opened.x + opened.width - 20, y: opened.y + opened.height / 2 });
  assert.ok(onTop, 'the content covers the panel');
  assert.ok(await radiusOf(panel) > 0);

  // Escape closes and gives the focus back; the arrow key opens again, a click outside and Tab close.
  await page.keyboard.press('Escape');
  assert.equal(await bell.getAttribute('aria-expanded'), 'false');
  assert.equal(await panel.count(), 0);
  assert.ok(await isFocused(bell));
  await page.keyboard.press('ArrowDown');
  assert.equal(await bell.getAttribute('aria-expanded'), 'true');
  await page.mouse.click(900, 600);
  assert.equal(await bell.getAttribute('aria-expanded'), 'false');
  await bell.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  assert.equal(await bell.getAttribute('aria-expanded'), 'false');

  // Narrow: the bell sits in the bar, outside the menu. Opening it closes the menu layer.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/account`);
  const toggle = await interactive(page.getByRole('button', { name: 'Menü', exact: true }));
  await interactive(bell);
  assert.ok(await bell.isVisible(), 'the bell is hidden behind the menu');
  await toggle.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await bell.focus();
  await page.keyboard.press('Enter');
  assert.equal(await bell.getAttribute('aria-expanded'), 'true');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  const narrow = await boxOf(panel);
  assert.ok(narrow.x >= 0 && narrow.x + narrow.width <= 390, 'the panel leaves the window');
  assert.ok(narrow.width >= 360, 'the panel does not take the width');
  assert.ok(await fitsWidth(page), 'horizontal scrolling with the open panel');
  await page.keyboard.press('Escape');
  assert.equal(await bell.getAttribute('aria-expanded'), 'false');
  assert.ok(await isFocused(bell));

  // CS 1.6: square panel.
  await openUserMenuEntry(page, 'Abmelden');
  await page.waitForURL(`${origin}/#login`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, origin, 'Zweiter', 'Passwort-Zwei-1');
  assert.equal(await page.locator('html').getAttribute('data-skin'), 'cs16');
  await (await interactive(bell)).press('Enter');
  await panel.waitFor();
  assert.equal(await radiusOf(panel), 0);
});

test('Glocke: Einträge öffnen und lesen per Tastatur, live in beiden Fenstern eines Kontos.', async (t) => {
  const { installation, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Anna-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
    ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}')`);
  // Ben has written Anna twice; the conversation only exists together with its messages.
  await installation.sql(`
    INSERT INTO direct_conversations (first_account_id, second_account_id)
      SELECT min(id), max(id) FROM accounts WHERE nickname IN ('Anna', 'Ben');
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
      SELECT a.id, c.id, gen_random_uuid(), 'Bist du da?', clock_timestamp()
      FROM accounts a, direct_conversations c WHERE a.nickname = 'Ben';
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
      SELECT a.id, c.id, gen_random_uuid(), 'Pizza um sieben', clock_timestamp()
      FROM accounts a, direct_conversations c WHERE a.nickname = 'Ben'
  `);
  const ben = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Ben'");
  const Cookie = (await login('Admin', 'Admin-Test-123')).headers.getSetCookie()[0]!.split(';')[0]!;
  const publish = async (title: string) => {
    const response = await request('/announcements/create', {
      method: 'POST', headers: { Cookie, Origin: origin }, body: new URLSearchParams({ title, body: 'Bitte alle lesen.' }),
    });
    assert.equal(response.status, 200);
  };
  await publish('Turnier um acht');

  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const first = await context.newPage();
  await signIn(first, origin, 'Anna', 'Passwort-Anna-1');
  const second = await context.newPage();
  await second.goto(`${origin}/account`);

  const bellOf = (page: Page, count: number) => page.getByRole('button', {
    name: count ? `Benachrichtigungen, ${count} neu` : 'Benachrichtigungen', exact: true,
  });
  const panelOf = (page: Page) => page.getByRole('region', { name: 'Benachrichtigungen' }).and(page.locator('.notification-panel'));
  const favicon = (page: Page) => page.locator('link[rel~="icon"]').first().getAttribute('href');
  const section = (page: Page, name: 'Neu' | 'Früher') => panelOf(page).getByRole('list', { name });

  // Two new entries: badge, window title and favicon.
  for (const page of [first, second]) await bellOf(page, 2).waitFor();
  await first.waitForFunction(() => document.title.startsWith('(2) '));
  await first.waitForFunction(() => document.querySelector('link[rel~="icon"]')!.getAttribute('href')!.startsWith('data:'));
  assert.equal(await bellOf(first, 2).innerText(), '2');
  await (await interactive(bellOf(second, 2))).press('Enter');
  assert.match(await section(second, 'Neu').innerText(), /Ankündigung: Turnier um acht[\s\S]*Ben · 2 neue Nachrichten[\s\S]*Pizza um sieben/);

  // Arrow keys reach "Alle als gelesen", the announcement and the conversation; Enter opens it.
  await (await interactive(bellOf(first, 2))).focus();
  await first.keyboard.press('ArrowDown');
  assert.ok(await isFocused(panelOf(first).getByRole('button', { name: 'Alle als gelesen' })));
  await first.keyboard.press('ArrowDown');
  await first.keyboard.press('ArrowDown');
  const conversation = panelOf(first).getByRole('link', { name: /Ben · 2 neue Nachrichten.*, ungelesen$/ });
  assert.ok(await isFocused(conversation));
  await Promise.all([first.waitForURL(`${origin}/chat/direct/${ben}`), first.keyboard.press('Enter')]);

  // Read in one window, gone from "Neu" in the other, whose panel stays open.
  await bellOf(second, 1).waitFor();
  await section(second, 'Früher').getByRole('link', { name: /Neue Nachricht von Ben/ }).waitFor();
  assert.equal(await section(second, 'Neu').getByRole('link').count(), 1);
  await bellOf(first, 1).waitFor();
  assert.equal(await panelOf(first).count(), 0);

  // Something new arrives in the open panel without moving the focus.
  const turnier = section(second, 'Neu').getByRole('link', { name: /Turnier um acht/ });
  await turnier.focus();
  await publish('Frühstück ab neun');
  await bellOf(second, 2).waitFor();
  assert.ok(await isFocused(turnier), 'the update moved the focus');

  // "Alle als gelesen": no badge any more, the focus rests on the heading.
  await second.keyboard.press('Home');
  await second.keyboard.press('Enter');
  await bellOf(second, 0).waitFor();
  await second.waitForFunction(() => document.activeElement?.tagName === 'H2');
  assert.equal(await section(second, 'Neu').count(), 0);
  assert.equal(await section(second, 'Früher').getByRole('link').count(), 3);
  await second.waitForFunction(() => !document.title.startsWith('('));
  assert.ok(!(await favicon(second))!.startsWith('data:'), 'the dot stayed on the favicon');
  await bellOf(first, 0).waitFor();

  // Moving between pages keeps the one connection, and the new bell loads once.
  await first.goto(`${origin}/account`);
  await first.waitForLoadState('networkidle');
  let sockets = 0;
  let loads = 0;
  first.on('websocket', () => { sockets += 1; });
  first.on('request', (sent) => { if (new URL(sent.url()).pathname === '/notifications') loads += 1; });
  const navigation = first.getByRole('navigation', { name: 'Hauptnavigation' });
  await Promise.all([
    first.waitForResponse((response) => new URL(response.url()).pathname === '/notifications'),
    first.waitForURL(`${origin}/`),
    navigation.getByRole('link', { name: 'Startseite' }).click(),
  ]);
  // Time for a second connection or load to show up.
  await first.waitForTimeout(500);
  assert.equal(sockets, 0, 'navigating opened a new connection');
  assert.equal(loads, 1);

  // Reading an announcement from the home page reads it in the bell as well.
  await publish('Siegerehrung');
  await bellOf(second, 1).waitFor();
  await first.goto(origin);
  await bellOf(first, 1).waitFor();
  await first.getByRole('link', { name: 'Siegerehrung' }).first().click();
  await bellOf(first, 0).waitFor();
  await bellOf(second, 0).waitFor();
});
