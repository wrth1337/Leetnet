import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

test('Admins delete a room message by keyboard; readers see "Message removed".', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
      SELECT a.id, r.id, gen_random_uuid(), 'Unpassender Spruch' FROM accounts a, chat_rooms r
      WHERE a.nickname = 'Tina' AND r.is_system;
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, password: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await signIn(page, origin, nickname, password);
    await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
    await page.getByRole('region', { name: 'Gespräch' }).getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
    await page.getByRole('log').getByText('Unpassender Spruch').waitFor();
    return page;
  };
  const tina = await open('Tina', 'Passwort-Chat-1');
  const admin = await open('Admin', 'Admin-Test-123');
  const button = /^Nachricht von Tina, .* löschen$/;
  assert.equal(await tina.getByRole('button', { name: button }).count(), 0);

  const log = admin.getByRole('log');
  const remove = log.getByRole('button', { name: button });
  const opacity = () => remove.evaluate((element) => getComputedStyle(element.closest('.chat-actions')!).opacity);
  await admin.mouse.move(0, 0);
  assert.equal(await opacity(), '0');
  // From the history, Tab reaches the sender's name and then the button, which becomes visible.
  await log.focus();
  await admin.keyboard.press('Tab');
  assert.ok(await log.getByRole('link', { name: 'Tina' }).evaluate((element) => element === document.activeElement));
  // Then the six reactions come first.
  for (let reaction = 0; reaction <= 6; reaction++) await admin.keyboard.press('Tab');
  assert.ok(await remove.evaluate((element) => element === document.activeElement));
  assert.equal(await opacity(), '1');
  await admin.keyboard.press('Enter');
  const dialog = admin.getByRole('dialog', { name: 'Nachricht löschen' });
  await dialog.getByRole('button', { name: 'Abbrechen' }).press('Enter');
  await log.getByText('Unpassender Spruch').waitFor();
  // Reopening before the browser has delivered the close event of the first dialog keeps the new one open.
  // A string, because tsx would add its name helper to a function declared in the page.
  await remove.evaluate((button) => new Function('button', `
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    return (async () => {
      await nextFrame(); await nextFrame();
      button.click();
      await nextFrame(); await nextFrame();
      document.querySelector('dialog[open] .dialog-actions button').click();
      await Promise.resolve();
      button.click();
      await nextFrame(); await nextFrame();
    })();
  `)(button));
  assert.ok(await dialog.isVisible());
  await dialog.getByRole('button', { name: 'Abbrechen' }).press('Enter');
  await remove.press('Enter');
  await dialog.getByRole('button', { name: 'Für alle löschen' }).press('Enter');
  await dialog.waitFor({ state: 'hidden' });

  for (const page of [admin, tina]) {
    await page.getByRole('log').getByText('Nachricht entfernt').waitFor();
    await page.getByRole('region', { name: 'Chats' }).getByText('Nachricht entfernt').waitFor();
    assert.equal(await page.getByText('Unpassender Spruch').count(), 0);
  }
  assert.equal(await remove.count(), 0);
  await tina.reload();
  await tina.getByRole('log').getByText('Nachricht entfernt').waitFor();
  assert.equal(await tina.getByText('Unpassender Spruch').count(), 0);
});

test('On a touch screen a long press on a message opens its actions.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
    SELECT a.id, r.id, gen_random_uuid(), 'Lange drücken' FROM accounts a, chat_rooms r
    WHERE a.nickname = 'Admin' AND r.is_system`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await signIn(page, origin, 'Admin', 'Admin-Test-123');
  await page.goto(`${origin}/chat`);
  await page.getByRole('region', { name: 'Chats' }).getByRole('link', { name: 'Allgemein' }).click();
  const log = page.getByRole('log');
  await log.getByText('Lange drücken').waitFor();
  const button = log.getByRole('button', { name: /^Nachricht von Admin, .* löschen$/ });
  const opacity = () => button.evaluate((element) => getComputedStyle(element.closest('.chat-actions')!).opacity);
  assert.equal(await opacity(), '0');

  // Playwright has no long press, so the touch is sent to the browser directly.
  const box = (await log.getByText('Lange drücken').boundingBox())!;
  const touch = await context.newCDPSession(page);
  const points = [{ x: box.x + 5, y: box.y + box.height / 2 }];
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
  await page.waitForFunction((element) => getComputedStyle(element!.closest('.chat-actions')!).opacity === '1', await button.elementHandle());
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await opacity(), '1');
  assert.ok(await log.getByText('Löschen', { exact: true }).isVisible());
  // The label fits into the button.
  assert.ok(await button.evaluate((element) => element.scrollWidth <= element.clientWidth));
  // A touch elsewhere closes them.
  await page.getByRole('heading', { level: 2, name: 'Allgemein' }).tap();
  assert.equal(await opacity(), '0');
});
