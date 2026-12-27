// Acceptance of the notifications (v0.4) against the offline Compose stack, as the product plan describes
// it: two accounts, bell, toast and sound, the unread counter of a room and the read state across logins.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { io } from 'socket.io-client';
import { isolatedInstallation } from '../fixtures/installation';
import { interactive, openUserMenuEntry } from '../fixtures/user-menu';

const adminPassword = 'Startpasswort-123';
const directTones = ['sine:659', 'sine:880'];
const announcementTones = ['sine:523', 'sine:659', 'sine:784'];

// Records every tone a page starts, so that "nothing played" can be told apart from "not heard".
const recordTones = `
  window.__tones = [];
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (when) {
    window.__tones.push(this.type + ':' + this.frequency.value);
    return start.call(this, when);
  };
`;

const tones = (page: Page) => page.evaluate(() => (window as unknown as { __tones: string[] }).__tones.splice(0));
// Time for a toast or a sound to show up, also where none must come.
const settle = (page: Page) => page.waitForTimeout(1_000);
// A browser plays at most one sound in 3 seconds.
const soundPause = (page: Page) => page.waitForTimeout(3_000);

type Credentials = { nickname: string; password: string };

test('Notifications in the offline stack: bell, toast, sound, room counter and read state across sign-ins.', async (t) => {
  const installation = isolatedInstallation(t, { initialPassword: adminPassword, isolatedNetwork: true });
  await installation.build();
  const origin = await installation.startWeb();

  const sessionOf = async ({ nickname, password }: Credentials) => {
    const response = await fetch(`${origin}/login`, {
      method: 'POST', headers: { Origin: origin }, body: new URLSearchParams({ nickname, password }), redirect: 'manual',
    });
    const cookie = response.headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie, `Login of ${nickname} set no cookie`);
    return { Cookie: cookie, Origin: origin };
  };

  // The organiser sets up two accounts and a room through the administration.
  const adminHeaders = await sessionOf({ nickname: 'Admin', password: adminPassword });
  const posted = async <T>(path: string, form: Record<string, string>) => {
    const response = await fetch(`${origin}${path}`, { method: 'POST', headers: adminHeaders, body: new URLSearchParams(form) });
    assert.ok(response.ok, `${path}: ${response.status} ${await response.clone().text()}`);
    return await response.json() as T;
  };
  const participant = async (firstName: string) => {
    const credentials = await posted<Credentials>('/admin/api/participants', { firstName, lastName: 'Abnahme' });
    const accountId = await installation.sql(`SELECT id FROM accounts WHERE nickname = '${credentials.nickname}'`);
    return { ...credentials, accountId };
  };
  const rita = await participant('Rita');
  const max = await participant('Max');
  const group = (await posted<{ id: string }>('/admin/api/groups', { name: 'Spieler' })).id;
  for (const { accountId } of [rita, max]) await posted(`/admin/api/groups/${group}`, { intent: 'add-member', accountId });
  await posted('/admin/api/rooms', { name: 'Turniere' });
  const room = await installation.sql("SELECT id FROM chat_rooms WHERE name = 'Turniere'");
  await posted(`/admin/api/rooms/${room}`, { intent: 'grant', groupId: group, access: 'write' });
  const publish = (title: string) => posted('/announcements/create', { title, body: 'Bitte bis 19 Uhr bestellen.' });

  // Max writes over the live connection, through the same gateway as the browsers.
  const socket = io(origin, {
    transports: ['websocket'], extraHeaders: await sessionOf(max), reconnection: false, forceNew: true,
  });
  t.after(() => socket.disconnect());
  await once(socket as never, 'connect');
  const send = async (chat: { kind: 'room'; id: string } | { kind: 'direct'; accountId: string }, body: string) =>
    assert.equal((await socket.timeout(5_000).emitWithAck('chat:send', { chat, clientMessageId: randomUUID(), body })).ok, true);
  const writeToRita = (body: string) => send({ kind: 'direct', accountId: rita.accountId }, body);

  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const externalRequests: string[] = [];

  const bell = (page: Page, count: number) => page.getByRole('button', {
    name: count ? `Benachrichtigungen, ${count} neu` : 'Benachrichtigungen', exact: true,
  });
  const panel = (page: Page) => page.getByRole('region', { name: 'Benachrichtigungen' }).and(page.locator('.notification-panel'));
  const section = (page: Page, name: 'Neu' | 'Früher') => panel(page).getByRole('list', { name });
  const toasts = (page: Page) => page.getByRole('region', { name: 'Hinweise' }).locator('.notification-toast');
  const frontToast = (page: Page) => toasts(page).and(page.locator('[data-depth="0"]'));
  const chatLink = (page: Page, unread: number) => page.getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: unread ? `Chat ${unread} ungelesen` : 'Chat', exact: true });
  // The entry of a chat in the list, with this many unread messages.
  const chatEntry = (page: Page, name: string, unread: number) => page.getByRole('region', { name: 'Chats' }).getByRole('link', {
    name: unread ? new RegExp(`^(Gerade online )?${name}.*(?<!\\d)${unread} ungelesen$`) : new RegExp(`^(Gerade online )?${name}(?!.*ungelesen)`),
  });
  const soundSwitch = (page: Page) => page.getByRole('region', { name: 'Benachrichtigungen' }).getByRole('switch', { name: 'Ton' });

  // Waits until the page reacts and gives it the interaction without which a browser stays silent.
  const ready = async (page: Page) => {
    await interactive(page.getByRole('button', { name: /^Benachrichtigungen/ }));
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Tab');
  };
  const signIn = async (page: Page) => {
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(rita.nickname);
    await page.getByLabel('Passwort').fill(rita.password);
    await Promise.all([page.waitForNavigation(), page.getByLabel('Passwort').press('Enter')]);
    await ready(page);
  };
  const signInAgain = async (page: Page) => {
    await openUserMenuEntry(page, 'Abmelden');
    await page.waitForURL(`${origin}/#login`);
    await signIn(page);
  };
  // A device of its own: separate session, storage and tabs. Requests outside the stack are refused.
  const newDevice = async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (new URL(url).origin === origin) return route.continue();
      externalRequests.push(url);
      return route.abort();
    });
    // tsx keeps function names with a helper that the browser does not know.
    await context.addInitScript('globalThis.__name = (value) => value;');
    await context.addInitScript(recordTones);
    const page = await context.newPage();
    await signIn(page);
    return page;
  };

  const page = await newDevice();

  // A direct message and the pizza announcement reach bell and toast, each with its sound.
  await writeToRita('Bist du da?');
  await bell(page, 1).waitFor();
  await frontToast(page).getByText('Bist du da?').waitFor();
  await settle(page);
  assert.deepEqual(await tones(page), directTones);
  await soundPause(page);
  await publish('Pizza bis 19 Uhr');
  await bell(page, 2).waitFor();
  await frontToast(page).getByText('Pizza bis 19 Uhr').waitFor();
  await settle(page);
  assert.deepEqual(await tones(page), announcementTones);
  await (await interactive(bell(page, 2))).press('Enter');
  await section(page, 'Neu').getByRole('link', { name: /Ankündigung: Pizza bis 19 Uhr.*, ungelesen$/ }).waitFor();
  await section(page, 'Neu').getByRole('link', { name: new RegExp(`Neue Nachricht von ${max.nickname}.*, ungelesen$`) }).waitFor();
  await page.keyboard.press('Escape');

  // A room message only raises the counter at its room.
  await Promise.all([page.waitForURL(`${origin}/chat`), chatLink(page, 1).click()]);
  await chatEntry(page, max.nickname, 1).waitFor();
  await toasts(page).first().waitFor({ state: 'detached', timeout: 20_000 });
  await soundPause(page);
  await tones(page);
  await send({ kind: 'room', id: room }, 'Finale um acht');
  await chatEntry(page, 'Turniere', 1).waitFor();
  await chatLink(page, 2).waitFor();
  await settle(page);
  assert.equal(await bell(page, 2).count(), 1);
  assert.equal(await toasts(page).count(), 0);
  assert.deepEqual(await tones(page), []);

  // The private chat is read; after the next login only the announcement is new.
  await chatEntry(page, max.nickname, 1).click();
  await page.waitForURL(`${origin}/chat/direct/${max.accountId}`);
  await bell(page, 1).waitFor();
  await chatLink(page, 1).waitFor();
  await signInAgain(page);
  await (await interactive(bell(page, 1))).press('Enter');
  await section(page, 'Neu').getByRole('link', { name: /Ankündigung: Pizza bis 19 Uhr/ }).waitFor();
  assert.equal(await section(page, 'Neu').getByRole('link').count(), 1);
  await section(page, 'Früher').getByRole('link', { name: new RegExp(`Neue Nachricht von ${max.nickname}`) }).waitFor();
  await page.keyboard.press('Escape');

  // The room's counter has survived the login and goes when the room is opened.
  await Promise.all([page.waitForURL(`${origin}/chat`), chatLink(page, 1).click()]);
  await chatEntry(page, 'Turniere', 1).click();
  await page.waitForURL(`${origin}/chat/rooms/${room}`);
  await chatEntry(page, 'Turniere', 0).waitFor();
  await chatLink(page, 0).waitFor();
  await bell(page, 1).waitFor();

  // Sound switched off in "My account" stays off after the next login, on a second device too.
  await openUserMenuEntry(page, 'Mein Konto');
  await page.waitForURL('**/account');
  await ready(page);
  assert.equal(await soundSwitch(page).getAttribute('aria-checked'), 'true');
  await soundSwitch(page).press('Space');
  await page.getByText('Der Ton ist ausgeschaltet.', { exact: false }).waitFor();
  await signInAgain(page);
  const second = await newDevice();
  for (const device of [page, second]) {
    await openUserMenuEntry(device, 'Mein Konto');
    await device.waitForURL('**/account');
    await ready(device);
    assert.equal(await soundSwitch(device).getAttribute('aria-checked'), 'false');
    await tones(device);
  }
  await soundPause(page);
  await writeToRita('Hörst du das?');
  // The toasts show that both devices were told; neither makes a sound.
  for (const device of [page, second]) await frontToast(device).getByText('Hörst du das?').waitFor();
  await publish('Siegerehrung');
  for (const device of [page, second]) await bell(device, 3).waitFor();
  await settle(page);
  for (const device of [page, second]) assert.deepEqual(await tones(device), []);

  assert.deepEqual(externalRequests, []);
});
