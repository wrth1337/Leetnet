import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Neu-1';

test('A mention shows as a highlighted name with a link to the profile, the own one stronger, with the current nickname.', async (t) => {
  const { installation: { sql }, origin, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}');`);
  const id = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, cleo] = [await id('Anna'), await id('Cleo')];
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');

  const Cookie = (await login('Ben', password)).headers.getSetCookie()[0]!.split(';')[0]!;
  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie, Origin: origin }, reconnection: false, forceNew: true });
  t.after(() => socket.disconnect());
  await once(socket as never, 'connect');
  const reply = await socket.timeout(5_000).emitWithAck('chat:send', {
    chat: { kind: 'room', id: general }, clientMessageId: randomUUID(), body: 'Hallo @Anna und @Cleo!', mentions: [anna, cleo],
  });
  assert.equal(reply.ok, true);
  await sql("UPDATE accounts SET nickname = 'Kleo' WHERE nickname = 'Cleo'");

  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 700 } })).newPage();
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Anna');
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  await Promise.all([page.waitForURL(`${origin}/chat`), page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: /^Chat/ }).click()]);
  await page.getByRole('region', { name: 'Chats' }).getByRole('link', { name: /^Allgemein/ }).click();
  const body = page.getByRole('region', { name: 'Gespräch' }).locator('.chat-message-body', { hasText: 'Hallo' });
  await body.waitFor();

  // The own mention carries the strong look and a hint for screen readers, the other one has the soft look.
  const own = body.locator('.mention[data-own]');
  assert.equal(await own.count(), 1);
  assert.equal((await own.textContent())!.trim(), '@Anna (erwähnt dich)');
  const other = body.locator('.mention:not([data-own])');
  assert.equal((await other.textContent())!.trim(), '@Kleo');
  assert.notEqual(
    await own.evaluate((element) => getComputedStyle(element).backgroundColor),
    await other.evaluate((element) => getComputedStyle(element).backgroundColor),
  );

  // Typing "@" offers the people of the room; the arrow keys and Enter choose, Esc closes.
  const field = page.getByRole('textbox', { name: /Nachricht/ });
  await field.pressSequentially('Danke @');
  const options = page.getByRole('listbox', { name: 'Personen erwähnen' }).getByRole('option');
  await options.first().waitFor();
  assert.ok(await options.count() >= 3);
  await field.pressSequentially('B');
  await page.getByRole('option', { name: /Ben/ }).waitFor();
  assert.equal(await options.count(), 1);
  await field.press('Escape');
  assert.equal(await options.count(), 0);
  await field.press('Backspace');
  await field.press('Backspace');
  await field.pressSequentially('@Be');
  await options.first().waitFor();
  await field.press('Tab');
  assert.equal(await field.inputValue(), 'Danke @Ben ');
  await field.press('Enter');
  const answer = page.locator('.chat-message-body', { hasText: 'Danke' });
  await answer.locator('.mention:not([data-own])', { hasText: '@Ben' }).waitFor();

  await Promise.all([page.waitForURL(`${origin}/people/${cleo}`), other.getByRole('link').click()]);
});
