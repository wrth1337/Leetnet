import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Neu-1';

test('Mentions reach the bell bundled per room with a toast, reading the room clears them, and nobody is notified for self or without read right.', async (t) => {
  const { installation: { sql }, origin, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}');
    INSERT INTO chat_rooms (name) VALUES ('Geheim');`);
  const id = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, ben, cleo] = [await id('Anna'), await id('Ben'), await id('Cleo')];
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const secret = await sql("SELECT id FROM chat_rooms WHERE name = 'Geheim'");
  // The second room is read by Ben alone: a new room has no grants, so only administration reaches it. Give Ben write access.
  await sql(`INSERT INTO groups (name) VALUES ('Geheimrunde');
    INSERT INTO group_memberships (account_id, group_id) SELECT ${ben}, id FROM groups WHERE name = 'Geheimrunde';
    INSERT INTO chat_room_grants (room_id, group_id, access) SELECT ${secret}, id, 'write' FROM groups WHERE name = 'Geheimrunde';`);

  const Cookie = (await login('Ben', password)).headers.getSetCookie()[0]!.split(';')[0]!;
  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie, Origin: origin }, reconnection: false, forceNew: true });
  t.after(() => socket.disconnect());
  await once(socket as never, 'connect');
  const send = async (room: string, body: string, mentions: string[]) => {
    const reply = await socket.timeout(5_000).emitWithAck('chat:send', {
      chat: { kind: 'room', id: room }, clientMessageId: randomUUID(), body, mentions,
    });
    assert.equal(reply.ok, true);
  };

  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 700 } })).newPage();
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Anna');
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  const bell = page.getByRole('button', { name: /^Benachrichtigungen/ });
  const panel = page.getByRole('region', { name: 'Benachrichtigungen' }).and(page.locator('.notification-panel'));

  // The tab has loaded the empty bell before anything arrives; the first state is not announced.
  await page.waitForLoadState('networkidle');
  await bell.waitFor();

  // One mention: a toast and an entry that names the sender and the room, with an excerpt of the text.
  await send(general, 'Hallo @Anna, kommst du?', [anna]);
  await page.locator('.notification-toast').getByText('Ben hat dich in Allgemein erwähnt').waitFor();
  await bell.click();
  const entry = panel.locator('.notification-entry[data-key]');
  await entry.getByText('Ben hat dich in Allgemein erwähnt').waitFor();
  assert.match(await entry.innerText(), /Hallo @Anna, kommst du\?/);

  // More mentions in the same room stay one entry; a mention of someone else, of oneself by Anna and in a room Anna cannot read adds nothing.
  await send(general, '@Anna nochmal', [anna]);
  await send(general, '@Cleo und @Anna', [cleo, anna]);
  await send(secret, '@Anna im Geheimraum', [anna]);
  await entry.getByText('3 Erwähnungen in Allgemein').waitFor();
  assert.equal(await entry.count(), 1);
  assert.equal(await sql(`SELECT count(*) FROM chat_message_mentions WHERE account_id = ${anna}`), '3');
  assert.equal(await sql(`SELECT count(*) FROM chat_message_mentions WHERE account_id = ${ben}`), '0');

  // Opening the room reads it, and the mentions with it.
  await Promise.all([page.waitForURL(`${origin}/chat/rooms/${general}`), entry.click()]);
  await page.getByRole('region', { name: 'Gespräch' }).locator('.chat-message-body', { hasText: 'nochmal' }).waitFor();
  await bell.click();
  await panel.getByText('Alles gelesen').waitFor();
  assert.equal(await panel.locator('.notification-entry').count(), 0);
});
