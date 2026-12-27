import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { eventually, launchChromium } from '../fixtures/browser';
import { io } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Anna-1';

async function signIn(page: Page, origin: string, nickname: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

// A hidden tab reports so; Playwright keeps every page visible.
const setVisibility = (page: Page, state: 'visible' | 'hidden') => page.evaluate((value) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);

const focusWithin = (locator: Locator) => locator.evaluate((element) => element.contains(document.activeElement));

test('Toasts: direct message and announcement, reachable by keyboard, in one tab per browser.', async (t) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, password);
  const hash = await hashPassword(password);
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
    ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}')`);
  const anna = await sql("SELECT id FROM accounts WHERE nickname = 'Anna'");
  const ben = await sql("SELECT id FROM accounts WHERE nickname = 'Ben'");
  const cookieOf = async (nickname: string) => (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
  const socket = io(origin, {
    transports: ['websocket'], extraHeaders: { Cookie: await cookieOf('Ben'), Origin: origin }, reconnection: false, forceNew: true,
  });
  t.after(() => socket.disconnect());
  await once(socket as never, 'connect');
  const send = async (body: string) => assert.equal((await socket.timeout(5_000).emitWithAck('chat:send',
    { chat: { kind: 'direct', accountId: anna }, clientMessageId: randomUUID(), body })).ok, true);
  const adminCookie = await cookieOf('Admin');
  const publish = async (title: string) => {
    const response = await request('/announcements/create', {
      method: 'POST', headers: { Cookie: adminCookie, Origin: origin },
      body: new URLSearchParams({ title, body: 'Bitte alle lesen.' }),
    });
    assert.equal(response.status, 200);
  };

  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  // tsx keeps function names with a helper that the browser does not know.
  await context.addInitScript('globalThis.__name = (value) => value;');
  const first = await context.newPage();
  await signIn(first, origin, 'Anna');
  const second = await context.newPage();
  await second.goto(`${origin}/account`);
  for (const page of [first, second]) {
    await interactive(page.getByRole('button', { name: 'Benachrichtigungen', exact: true }));
    await page.waitForLoadState('networkidle');
  }

  const region = (page: Page) => page.getByRole('region', { name: 'Hinweise' });
  const toasts = (page: Page) => region(page).locator('.notification-toast');
  const front = (page: Page) => region(page).locator('.notification-toast[data-depth="0"]');
  const bell = (page: Page, count: number) => page.getByRole('button', {
    name: count ? `Benachrichtigungen, ${count} neu` : 'Benachrichtigungen', exact: true,
  });
  // Time for a toast to show up where none is expected.
  const none = async (page: Page) => {
    await page.waitForTimeout(800);
    assert.equal(await toasts(page).count(), 0);
  };

  // The tab used last shows the toast, the other one does not.
  await first.keyboard.press('Shift');
  await send('Bist du da?');
  await front(first).getByText('Bist du da?').waitFor();
  assert.match(await front(first).innerText(), /Ben[\s\S]*jetzt[\s\S]*Bist du da\?[\s\S]*Öffnen[\s\S]*Später/);
  await bell(second, 1).waitFor();
  await none(second);

  // Tab reaches it after the content; the focus holds the time.
  for (let step = 0; step < 40 && !await focusWithin(region(first)); step++) await first.keyboard.press('Tab');
  assert.ok(await focusWithin(front(first)), 'Tab does not reach the toast');
  // The bar is the clock of the toast: it stands still while the focus is there.
  const countdown = () => front(first).evaluate((element) => element.getAnimations({ subtree: true })
    .filter((animation) => animation.effect?.getTiming().duration === 6000)
    .map((animation) => `${animation.playState} ${animation.currentTime}`));
  await eventually(async () => assert.match((await countdown()).join(), /^paused /));
  const held = await countdown();
  await first.waitForTimeout(300);
  assert.deepEqual(await countdown(), held, 'the toast runs although it has the focus');
  assert.equal(await toasts(first).count(), 1);

  // "Later" hides it; the entry stays new, and the focus does not get lost.
  await front(first).getByRole('button', { name: 'Später' }).press('Enter');
  await toasts(first).waitFor({ state: 'detached' });
  assert.ok(await bell(first, 1).isVisible());
  assert.notEqual(await first.evaluate(() => document.activeElement?.tagName), 'BODY');

  // More of the same conversation update its one toast, which stays in the one that is pointed at.
  await send('Pizza?');
  await front(first).getByText('Pizza?').waitFor();
  await front(first).hover();
  await send('Um sieben');
  await front(first).getByText('Um sieben').waitFor();
  assert.equal(await toasts(first).count(), 1);
  assert.match(await front(first).innerText(), /Ben\s+3 neue Nachrichten/);

  // An announcement while pointing there lines up behind; the front stays where it is.
  await publish('Turnier um acht');
  await toasts(first).nth(1).waitFor();
  assert.match(await front(first).innerText(), /Ben\s+3 neue Nachrichten/);
  assert.equal(await toasts(first).nth(1).getAttribute('inert'), '');

  // Left alone, the front one runs out and the announcement comes forward; a click on it opens and reads it.
  await first.mouse.move(600, 100);
  await front(first).getByText('Turnier um acht').waitFor({ timeout: 12_000 });
  assert.equal(await toasts(first).count(), 1);
  await Promise.all([first.waitForURL(/\/announcements\/\d+$/), front(first).getByText('Ankündigung · Bitte alle lesen.').click()]);
  await toasts(first).waitFor({ state: 'detached' });
  await bell(first, 1).waitFor();

  // "Open" by keyboard leads to the conversation and reads it.
  await send('Kommst du?');
  await front(first).getByText('Kommst du?').waitFor();
  await Promise.all([
    first.waitForURL(`${origin}/chat/direct/${ben}`),
    front(first).getByRole('link', { name: 'Öffnen' }).press('Enter'),
  ]);
  await bell(first, 0).waitFor();
  await none(first);

  // No toast for the open conversation, in neither window.
  await send('Schon gesehen?');
  await first.getByRole('region', { name: 'Gespräch' }).getByText('Schon gesehen?').waitFor();
  await none(first);
  await none(second);

  // No visible tab, no toast; coming back does not show it afterwards either.
  for (const page of [first, second]) await setVisibility(page, 'hidden');
  await publish('Frühstück ab neun');
  for (const page of [first, second]) await bell(page, 1).waitFor();
  await none(first);
  await none(second);

  // With the tab used last hidden, the visible one shows it; narrow it takes the width, in CS 1.6 square.
  await second.setViewportSize({ width: 390, height: 844 });
  await second.evaluate(() => { document.documentElement.dataset.skin = 'cs16'; });
  await setVisibility(second, 'visible');
  await none(second);
  await publish('Siegerehrung');
  await front(second).getByText('Siegerehrung').waitFor();
  await front(second).hover();
  const box = (await front(second).boundingBox())!;
  assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.width >= 370, `the toast is ${box.width} px wide at ${box.x}`);
  assert.equal(await front(second).evaluate((element) => getComputedStyle(element).borderTopLeftRadius), '0px');
  await none(first);
  await front(second).getByRole('button', { name: 'Hinweis schließen' }).click();
  await toasts(second).waitFor({ state: 'detached' });
});
