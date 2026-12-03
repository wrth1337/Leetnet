import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium, type Page } from 'playwright';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

test('Admins löschen eine Raumnachricht per Tastatur; Leser sehen „Nachricht entfernt“.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
      SELECT a.id, r.id, gen_random_uuid(), 'Unpassender Spruch' FROM accounts a, chat_rooms r
      WHERE a.nickname = 'Tina' AND r.is_system;
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, password: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await signIn(page, origin, nickname, password);
    await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
    await page.getByRole('region', { name: 'Chats' }).getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
    await page.getByRole('log').getByText('Unpassender Spruch').waitFor();
    return page;
  };
  const tina = await open('Tina', 'Passwort-Chat-1');
  const admin = await open('Admin', 'Admin-Test-123');
  const button = /^Nachricht von Tina, .* löschen$/;
  assert.equal(await tina.getByRole('button', { name: button }).count(), 0);

  const log = admin.getByRole('log');
  const remove = log.getByRole('button', { name: button });
  const opacity = () => remove.evaluate((element) => getComputedStyle(element.closest('.chat-moderation')!).opacity);
  await admin.mouse.move(0, 0);
  assert.equal(await opacity(), '0');
  // From the history, Tab reaches the button and makes it visible.
  await log.focus();
  await admin.keyboard.press('Tab');
  assert.ok(await remove.evaluate((element) => element === document.activeElement));
  assert.equal(await opacity(), '1');
  await admin.keyboard.press('Enter');
  const dialog = admin.getByRole('dialog', { name: 'Nachricht löschen' });
  await dialog.getByRole('button', { name: 'Abbrechen' }).press('Enter');
  await log.getByText('Unpassender Spruch').waitFor();
  await remove.press('Enter');
  await dialog.getByRole('button', { name: 'Löschen' }).press('Enter');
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
