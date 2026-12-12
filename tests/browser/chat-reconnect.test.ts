import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import type { Route, WebSocketRoute } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { io } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

// Tina reads the general room, where Ben wrote two messages, over a live connection the test can cut.
async function openGeneralRoom(t: TestContext) {
  const { installation, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Tina', 'Tina', 'Teilnehmer', '${hash}'), ('Ben', 'Ben', 'Schreiber', '${hash}');
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
      SELECT a.id, r.id, gen_random_uuid(), m.body FROM accounts a, chat_rooms r, (VALUES (1, 'Alter Spruch'), (2, 'Bleibt stehen')) m(n, body)
      WHERE a.nickname = 'Ben' AND r.is_system ORDER BY m.n;
  `);
  const general = await installation.sql('SELECT id FROM chat_rooms WHERE is_system');
  const removed = await installation.sql(`SELECT id FROM chat_messages WHERE body = 'Alter Spruch'`);

  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  // Every live connection runs through this proxy, so the test can cut it and keep new attempts out.
  let blocked = false;
  let open: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/socket\.io\//, (route) => {
    if (blocked) return void route.close();
    route.connectToServer();
    open = route;
  });

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Tina');
  await page.getByLabel('Passwort').fill('Passwort-Chat-1');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
  const status = (text: RegExp) => page.getByRole('region', { name: 'Gespräch' }).getByRole('status').filter({ hasText: text }).waitFor();
  await status(/^Verbunden$/);
  const log = page.getByRole('log');
  await log.getByText('Alter Spruch').waitFor();

  const send = async (body: string) => {
    const Cookie = (await login('Ben', 'Passwort-Chat-1')).headers.getSetCookie()[0]!.split(';')[0]!;
    const ben = io(origin, { transports: ['websocket'], extraHeaders: { Cookie, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => ben.disconnect());
    const reply = await ben.timeout(5_000).emitWithAck('chat:send',
      { chat: { kind: 'room', id: general }, clientMessageId: randomUUID(), body }) as { ok: boolean };
    assert.equal(reply.ok, true);
  };
  const disconnect = async () => {
    blocked = true;
    await open!.close();
    await status(/^Getrennt/);
  };
  const reconnect = async () => {
    blocked = false;
    await status(/^Verbunden$/);
  };
  return { installation, origin, request, login, page, log, general, removed, send, disconnect, reconnect };
}

test('Nach einem Verbindungsabbruch zeigt der geöffnete Chat verpasste Nachrichten einmal und Löschungen.', async (t) => {
  const { origin, request, login, page, log, general, removed, send, disconnect, reconnect } = await openGeneralRoom(t);

  await disconnect();

  // Meanwhile Ben writes and the admin removes a message Tina still sees.
  await send('Verpasste Nachricht');
  const adminCookie = (await login('Admin', 'Admin-Test-123')).headers.getSetCookie()[0]!.split(';')[0]!;
  const removal = await request(`/chat/rooms/${general}/messages/${removed}`,
    { method: 'DELETE', headers: { Cookie: adminCookie, Origin: origin } });
  assert.ok(removal.ok);
  await page.waitForTimeout(500);
  assert.equal(await log.getByText('Verpasste Nachricht').count(), 0);
  assert.equal(await log.getByText('Alter Spruch').count(), 1);

  await reconnect();
  await log.getByText('Verpasste Nachricht').waitFor();
  await log.getByText('Nachricht entfernt').waitFor();
  assert.equal(await log.getByText('Verpasste Nachricht').count(), 1);
  assert.equal(await log.getByText('Alter Spruch').count(), 0);
  await log.getByText('Bleibt stehen').waitFor();
  // The chat list caught up as well.
  await page.getByRole('region', { name: 'Chats' }).getByText('Verpasste Nachricht').waitFor();
});

test('Schlägt das Nachladen nach dem Verbinden fehl, wird es wiederholt und bis dahin nichts als gelesen gemerkt.', async (t) => {
  const { installation, page, log, send, disconnect, reconnect } = await openGeneralRoom(t);
  const readUpTo = () => installation.sql(`
    SELECT m.body FROM chat_read_states s JOIN accounts a ON a.id = s.account_id
    JOIN chat_messages m ON m.id = s.last_read_message_id WHERE a.nickname = 'Tina'
  `);
  const until = async (expected: string) => {
    for (let attempt = 0; attempt < 100 && await readUpTo() !== expected; attempt++) await page.waitForTimeout(100);
    assert.equal(await readUpTo(), expected);
  };
  await until('Bleibt stehen');

  let failures = 0;
  const fail = (route: Route) => { failures++; return route.fulfill({ status: 500, body: '' }); };
  await page.route('**/messages?since=*', fail);
  await disconnect();
  await send('Verpasste Nachricht');
  await reconnect();
  await send('Spätere Nachricht');
  await log.getByText('Spätere Nachricht').waitFor();
  // Long enough for a second attempt and for a read report that must not happen.
  await page.waitForTimeout(1_500);
  assert.ok(failures > 1);
  assert.equal(await log.getByText('Verpasste Nachricht').count(), 0);
  assert.equal(await readUpTo(), 'Bleibt stehen');

  await page.unroute('**/messages?since=*', fail);
  await log.getByText('Verpasste Nachricht').waitFor();
  await until('Spätere Nachricht');
});
