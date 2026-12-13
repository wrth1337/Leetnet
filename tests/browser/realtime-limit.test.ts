import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Ein Tab über der Grenze sagt, warum er nicht verbunden ist, und verbindet sich beim Zurückkehren.', async (t) => {
  const { origin, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const [name, value] = (await login('Admin', 'Admin-Test-123')).headers.getSetCookie()[0]!.split(';')[0]!.split('=') as [string, string];
  // The other tabs of this session hold every place.
  const others = await Promise.all(Array.from({ length: 10 }, async () => {
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: `${name}=${value}`, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => socket.disconnect());
    await once(socket as never, 'connect');
    return socket;
  }));

  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addCookies([{ name, value, url: origin }]);
  const page = await context.newPage();
  let handshakes = 0;
  page.on('websocket', () => { handshakes += 1; });
  await page.goto(origin);
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
  await page.getByRole('region', { name: 'Chats' }).getByRole('link', { name: 'Allgemein' }).click();
  const conversation = page.getByRole('region', { name: 'Gespräch' });
  await conversation.getByRole('status').filter({ hasText: /^Zu viele Tabs – nicht verbunden$/ }).waitFor();
  await conversation.getByText('Zu viele Leetnet-Tabs sind offen.', { exact: false }).waitFor();
  assert.equal(await conversation.getByRole('button', { name: 'Senden' }).isDisabled(), true);

  // No retries on a timer; the pause is longer than the one after a lost connection.
  await page.waitForTimeout(6_000);
  assert.equal(handshakes, 1);

  others[0]!.disconnect();
  // Coming back to the tab asks again.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await conversation.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
});
