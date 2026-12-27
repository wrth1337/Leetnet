import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { io } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openUserMenuEntry } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Anna-1';

// Records every tone a page starts, so that "nothing played" can be told apart from "not heard".
const recordTones = `
  window.__tones = [];
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (when) {
    window.__tones.push(this.type + ':' + this.frequency.value);
    return start.call(this, when);
  };
`;

// A hidden tab reports so; Playwright keeps every page visible.
const setVisibility = (page: Page, state: 'visible' | 'hidden') => page.evaluate((value) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);

const tones = (page: Page) => page.evaluate(() => (window as unknown as { __tones: string[] }).__tones.splice(0));

test('Notification sound: per kind and skin, in one tab, throttled and switchable off in "My account".', async (t) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, password);
  const hash = await hashPassword(password);
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
    ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}')`);
  const anna = await sql("SELECT id FROM accounts WHERE nickname = 'Anna'");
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
  await context.addInitScript(recordTones);
  // The pause between two sounds goes by the page's clock, which the test moves forward instead of waiting.
  await context.clock.install();

  const ready = async (page: Page) => {
    await interactive(page.getByRole('button', { name: 'Benachrichtigungen', exact: false }));
    await page.waitForLoadState('networkidle');
  };
  const first = await context.newPage();
  await first.goto(origin);
  await first.getByLabel('Nickname').fill('Anna');
  await first.getByLabel('Passwort').fill(password);
  await Promise.all([first.waitForURL('**/account'), first.getByLabel('Passwort').press('Enter')]);
  await first.goto(origin);
  await openUserMenuEntry(first, 'Mein Konto');
  await first.waitForURL('**/account');
  await ready(first);

  const card = (page: Page) => page.getByRole('region', { name: 'Benachrichtigungen' });
  const toggle = (page: Page) => card(page).getByRole('switch', { name: 'Ton' });
  const bell = (page: Page, count: number) => page.getByRole('button', { name: `Benachrichtigungen, ${count} neu`, exact: true });
  // Time for the tabs to agree and, where nothing is expected, for a sound that must not come: real time.
  const settle = (page: Page) => page.waitForTimeout(800);
  // Longer than the pause after a sound.
  const pause = () => context.clock.runFor(3_000);
  const softDirect = ['sine:659', 'sine:880'];

  // On for a new account; "Play sound" plays the sound of a direct message, by keyboard.
  assert.equal(await toggle(first).getAttribute('aria-checked'), 'true');
  await (await interactive(card(first).getByRole('button', { name: 'Ton anhören' }))).press('Enter');
  await settle(first);
  assert.deepEqual(await tones(first), softDirect);

  // Of two tabs only the one used last plays, and the next sound has to wait.
  const second = await context.newPage();
  await second.goto(`${origin}/account`);
  await ready(second);
  await second.keyboard.press('Tab');
  await first.keyboard.press('Tab');
  await send('Bist du da?');
  await bell(second, 1).waitFor();
  await settle(first);
  assert.deepEqual(await tones(first), softDirect);
  assert.deepEqual(await tones(second), []);
  await publish('Gleich danach');
  await bell(first, 2).waitFor();
  await settle(first);
  assert.deepEqual([...await tones(first), ...await tones(second)], []);

  // Without any visible tab the one used last still plays; an announcement has three rising tones.
  await pause();
  for (const page of [first, second]) await setVisibility(page, 'hidden');
  await publish('Pizza ist da');
  await bell(first, 3).waitFor();
  await settle(first);
  assert.deepEqual(await tones(first), ['sine:523', 'sine:659', 'sine:784']);
  assert.deepEqual(await tones(second), []);
  for (const page of [first, second]) await setVisibility(page, 'visible');

  // CS 1.6 beeps differently.
  await pause();
  await first.keyboard.press('Tab');
  await first.evaluate(() => { document.documentElement.dataset.skin = 'cs16'; });
  await send('Noch da?');
  await settle(first);
  await settle(first);
  assert.deepEqual(await tones(first), ['square:1400', 'square:1050']);

  // A failed save puts the switch back and says so.
  await first.route('**/account/sound', (route) => route.fulfill({ status: 500, json: { error: 'Nicht gespeichert.' } }));
  await toggle(first).press('Space');
  await card(first).getByText('Nicht gespeichert.').waitFor();
  assert.equal(await toggle(first).getAttribute('aria-checked'), 'true');
  await first.unroute('**/account/sound');

  // Switched off, nothing plays, in the other tab neither, although it was open before.
  await toggle(first).press('Space');
  await card(first).getByText('Der Ton ist ausgeschaltet.', { exact: false }).waitFor();
  await pause();
  await send('Hörst du das?');
  await publish('Stille');
  await settle(first);
  await settle(first);
  assert.deepEqual([...await tones(first), ...await tones(second)], []);
  await second.keyboard.press('Tab');
  await send('Und jetzt?');
  await settle(second);
  await settle(second);
  assert.deepEqual([...await tones(first), ...await tones(second)], []);

  // The choice is on the account; switched on again, a page nobody has touched yet stays silent.
  await first.reload();
  await ready(first);
  assert.equal(await toggle(first).getAttribute('aria-checked'), 'false');
  await toggle(first).press('Space');
  await card(first).getByText('Der Ton ist eingeschaltet.', { exact: false }).waitFor();
  await second.close();
  await first.reload();
  await ready(first);
  await tones(first);
  await pause();
  await publish('Ungehört');
  await settle(first);
  await settle(first);
  assert.deepEqual(await tones(first), []);
});
