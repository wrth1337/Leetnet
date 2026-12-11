import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Eine abgewiesene Nachricht nennt den Grund.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO groups (name) VALUES ('Küche');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Tina' AND g.name = 'Küche';
    INSERT INTO chat_rooms (name) VALUES ('Küchenfunk');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'write' FROM chat_rooms r, groups g WHERE r.name = 'Küchenfunk' AND g.name = 'Küche';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Tina');
  await page.getByLabel('Passwort').fill('Passwort-Chat-1');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([
    page.waitForURL(`${origin}/chat`),
    page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click(),
  ]);
  await page.getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();
  const open = async (room: string) => {
    await page.getByRole('region', { name: 'Chats' }).getByRole('link', { name: room }).press('Enter');
    const field = page.getByRole('textbox', { name: `Nachricht an ${room}` });
    await field.waitFor();
    return { field, log: page.getByRole('log', { name: `Nachrichten in ${room}` }) };
  };
  const send = async (field: ReturnType<typeof page.getByRole>, text: string) => {
    await field.fill(text);
    await field.press('Enter');
  };

  // The right to write is withdrawn behind the back of the open window.
  const kitchen = await open('Küchenfunk');
  await sql(`UPDATE chat_room_grants SET access = 'read'`);
  await send(kitchen.field, 'Pizza ist da');
  await kitchen.log.getByRole('alert').filter({ hasText: 'Nicht gesendet: Du hast hier kein Schreibrecht.' }).waitFor();
  await kitchen.log.getByRole('button', { name: 'Erneut senden' }).waitFor();
  assert.equal(await sql('SELECT count(*) FROM chat_messages'), '0');

  // The refused attempt above already counted, so the limit of 20 is reached within these.
  const general = await open('Allgemein');
  for (let number = 1; number <= 20; number++) await send(general.field, `Nachricht ${number}`);
  await general.log.getByRole('alert')
    .filter({ hasText: 'Nicht gesendet: Sendelimit erreicht. Warte ein paar Sekunden.' }).waitFor();
});
