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

test('Reactions appear live for a second reader, show the names and can be taken back.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
      SELECT a.id, r.id, gen_random_uuid(), 'Eine Nachricht zum Reagieren' FROM accounts a, chat_rooms r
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
    await page.getByRole('log').getByText('Eine Nachricht zum Reagieren').waitFor();
    return page;
  };
  const tina = await open('Tina', 'Passwort-Chat-1');
  const admin = await open('Admin', 'Admin-Test-123');

  // The bar is hidden until the row is hovered or focused.
  const bar = admin.getByRole('log').getByRole('group', { name: 'Reagieren' });
  const opacity = () => bar.evaluate((element) => getComputedStyle(element.closest('.chat-actions')!).opacity);
  await admin.mouse.move(0, 0);
  assert.equal(await opacity(), '0');
  await admin.getByRole('log').getByText('Eine Nachricht zum Reagieren').hover();
  assert.equal(await opacity(), '1');
  assert.equal(await bar.getByRole('button').count(), 6);
  await bar.getByRole('button', { name: 'Mit 👍 reagieren' }).click();

  // The chip shows for the sender without a reload, the own one is not highlighted for her.
  const tinaChip = tina.getByRole('log').getByRole('button', { name: '👍 1: Admin' });
  await tinaChip.waitFor();
  assert.equal(await tinaChip.getAttribute('aria-pressed'), 'false');
  await tinaChip.click();

  const adminChip = admin.getByRole('log').getByRole('button', { name: /^👍 2: / });
  await adminChip.waitFor();
  assert.equal(await adminChip.getAttribute('aria-pressed'), 'true');
  await adminChip.hover();
  const tooltip = admin.getByRole('tooltip');
  await tooltip.waitFor();
  assert.match(await tooltip.innerText(), /Admin \(du\)/);
  assert.match(await tooltip.innerText(), /Tina/);

  // Pressing the own chip takes the reaction back; the other one stays.
  await adminChip.click();
  await admin.getByRole('log').getByRole('button', { name: '👍 1: Tina' }).waitFor();
  await tina.getByRole('log').getByRole('button', { name: '👍 1: Tina (du)' }).waitFor();
  await tina.getByRole('log').getByRole('button', { name: '👍 1: Tina (du)' }).click();
  await admin.getByRole('log').getByRole('list', { name: 'Reaktionen' }).waitFor({ state: 'detached' });
});
