import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { io } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openAdminArea } from '../fixtures/user-menu';
import { openSession } from '../fixtures/session';

const focused = (locator: Locator) => locator.evaluate((element) => element === document.activeElement);

async function tabTo(page: Page, locator: Locator) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await focused(locator)) return;
    await page.keyboard.press('Tab');
  }
  assert.fail('The control cannot be reached with Tab.');
}

test('An admin switches the programme off and on again with the keyboard; a second tab follows at once.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext();
  const page = await context.newPage();

  await openSession(page, origin, 'Admin', 'Admin-Test-123');
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);

  const second = await context.newPage();
  await second.goto(`${origin}/admin/settings`);

  const programme = page.getByRole('switch', { name: 'Programm', exact: true });
  const elsewhere = second.getByRole('switch', { name: 'Programm', exact: true });
  const state = (checked: boolean) => `[role="switch"][aria-checked="${checked}"][aria-describedby="feature-schedule-description"]`;
  assert.equal(await programme.getAttribute('aria-checked'), 'true');

  await tabTo(page, programme);
  await page.keyboard.press('Space');
  const dialog = page.getByRole('dialog', { name: 'Programm ausschalten?' });
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /Die Daten bleiben erhalten/);
  assert.match(await dialog.innerText(), /Turnierzeiten im Programm/);

  // Escape changes nothing and returns to the switch. The browser reports a closed dialog only later, so the report is
  // held back here: asking again must not depend on it.
  // As a string: the test loader wraps a named function in a helper that the page does not have.
  await page.evaluate(`
    const hold = (event) => event.stopImmediatePropagation();
    window.addEventListener('close', hold, true);
    window.releaseCloseEvents = () => window.removeEventListener('close', hold, true);
  `);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await programme.getAttribute('aria-checked'), 'true');
  assert.equal(await focused(programme), true);

  await page.keyboard.press('Space');
  await dialog.waitFor();
  await page.evaluate('window.releaseCloseEvents()');
  await tabTo(page, dialog.getByRole('button', { name: 'Ausschalten' }));
  await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  await page.locator(state(false)).waitFor();
  assert.equal(await focused(programme), true);
  await second.locator(state(false)).waitFor();

  await page.reload();
  await page.locator(state(false)).waitFor();

  // Switching on needs no confirmation.
  await tabTo(page, programme);
  await page.keyboard.press('Space');
  await page.locator(state(true)).waitFor();
  await second.locator(state(true)).waitFor();
  assert.equal(await elsewhere.getAttribute('aria-checked'), 'true');
  assert.equal(await page.getByRole('dialog').count(), 0);
});

test('Switching chat and tournaments off removes them for a participant at once; switched on, all is back.', async (t) => {
  const { installation, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'Gast' AND g.name = 'Teilnehmer'`);
  const gastId = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Gast'");
  // A direct message, so the bell and the chat have something to show.
  const adminCookie = (await login('Admin', 'Admin-Test-123')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: adminCookie, Origin: origin }, reconnection: false });
  t.after(() => socket.disconnect());
  const sent = await socket.timeout(5_000).emitWithAck('chat:send', {
    chat: { kind: 'direct', accountId: gastId }, clientMessageId: randomUUID(), body: 'Bist du da?',
  }) as { ok: boolean };
  assert.equal(sent.ok, true);

  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const signIn = async (nickname: string, password: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await openSession(page, origin, nickname, password);
    return page;
  };
  const admin = await signIn('Admin', 'Admin-Test-123');
  await Promise.all([admin.waitForURL('**/admin/settings'), openAdminArea(admin)]);
  const participant = await signIn('Gast', 'Teilnehmer-Test-123');

  const navigation = participant.getByRole('navigation', { name: 'Hauptnavigation' });
  const entry = (name: string) => navigation.getByRole('link', { name: new RegExp(`^${name}`) });
  const heading = (name: string) => participant.getByRole('main').getByRole('heading', { name, exact: true });
  const bell = participant.getByRole('button', { name: /^Benachrichtigungen/ });
  const panel = participant.locator('.notification-panel');
  await entry('Startseite').click();
  await heading('Ungelesene Chats').waitFor();
  await heading('Programm heute').waitFor();
  await participant.getByRole('button', { name: 'Benachrichtigungen, 1 neu' }).waitFor();
  const sections = await participant.getByRole('main').getByRole('heading', { level: 2 }).allInnerTexts();
  await entry('Chat').click();
  await participant.waitForURL('**/chat/rooms/*');
  const oldAddress = `${origin}/chat/direct/${await installation.sql("SELECT id FROM accounts WHERE nickname = 'Admin'")}`;

  const switchOff = async (name: string) => {
    await admin.getByRole('switch', { name, exact: true }).click();
    const dialog = admin.getByRole('dialog', { name: `${name} ausschalten?` });
    await dialog.getByRole('button', { name: 'Ausschalten' }).click();
    await dialog.waitFor({ state: 'hidden' });
  };
  await switchOff('Chat');
  await switchOff('Turniere');

  // The open chat turns into the status page without a reload.
  await participant.getByRole('heading', { name: 'Diese Funktion ist ausgeschaltet' }).waitFor();
  await entry('Chat').waitFor({ state: 'detached' });
  await entry('Turniere').waitFor({ state: 'detached' });
  await participant.goto(oldAddress);
  await participant.getByRole('heading', { name: 'Diese Funktion ist ausgeschaltet' }).waitFor();
  await participant.getByRole('main').getByRole('link', { name: 'Zur Startseite' }).click();
  await heading('Ankündigungen').waitFor();
  assert.equal(await heading('Ungelesene Chats').count(), 0);
  assert.equal(await entry('Chat').count(), 0);
  // The bell stays for the announcements, without the direct message.
  await participant.getByRole('button', { name: 'Benachrichtigungen', exact: true }).click();
  await panel.waitFor();
  assert.doesNotMatch(await panel.innerText(), /Bist du da/);
  await participant.keyboard.press('Escape');

  await switchOff('Ankündigungen');
  // Nothing is left that notifies.
  await bell.waitFor({ state: 'detached' });

  // One after the other: the participant's sidebar shows that each one has been saved.
  for (const name of ['Chat', 'Turniere', 'Ankündigungen']) {
    await admin.getByRole('switch', { name, exact: true }).click();
    await entry(name).waitFor();
  }
  await heading('Ungelesene Chats').waitFor();
  await participant.getByRole('button', { name: 'Benachrichtigungen, 1 neu' }).waitFor();
  assert.deepEqual(await participant.getByRole('main').getByRole('heading', { level: 2 }).allInnerTexts(), sections);
});
