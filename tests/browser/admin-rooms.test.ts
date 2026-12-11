import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openAdminArea } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

test('Ein über die Verwaltung angelegter Raum erscheint live im Chat und lässt sich dort wieder löschen.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Tina';
  `);
  const participants = await installation.sql('SELECT g.name FROM groups g JOIN installation i ON i.participant_group_id = g.id');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, password: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await signIn(page, origin, nickname, password);
    return page;
  };

  const tina = await open('Tina', 'Passwort-Chat-1');
  await tina.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
  const list = tina.getByRole('region', { name: 'Chats' });
  await tina.getByRole('region', { name: 'Gespräch' }).getByRole('status').filter({ hasText: /^Verbunden$/ }).waitFor();

  const admin = await open('Admin', 'Admin-Test-123');
  await openAdminArea(admin);
  await admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Chaträume' }).click();
  await admin.waitForURL('**/admin/chat-rooms');
  const rooms = admin.getByRole('list', { name: 'Chaträume' });
  const details = (name: string) => admin.getByRole('complementary', { name: `Details: ${name}` });
  const choose = async (name: string) => {
    await (await interactive(rooms.getByRole('link', { name: new RegExp(`^${name}`) }))).press('Enter');
    await details(name).waitFor();
  };
  // The system room offers nothing but closing its details.
  await choose('Allgemein');
  await details('Allgemein').getByText('Systemraum, nicht änderbar').waitFor();
  assert.equal(await details('Allgemein').getByRole('button').count(), 1);

  await admin.getByRole('button', { name: 'Raum anlegen' }).press('Enter');
  const create = admin.getByRole('dialog', { name: 'Raum anlegen' });
  await create.getByLabel('Name des Raums').fill('Turniere');
  await create.getByLabel('Name des Raums').press('Enter');
  await create.getByText('Der Raum wurde angelegt.').waitFor();
  await create.getByRole('button', { name: 'Schließen' }).press('Enter');

  await choose('Turniere');
  await details('Turniere').getByRole('button', { name: 'Freigaben ändern' }).press('Enter');
  const grants = admin.getByRole('dialog', { name: 'Freigaben' });
  await grants.getByLabel(participants).selectOption('write');
  await grants.getByText(`Die Freigabe für „${participants}“ wurde gespeichert.`).waitFor();
  await grants.getByRole('button', { name: 'Schließen' }).press('Enter');
  await details('Turniere').getByText(`${participants}: Schreiben`).waitFor();

  // The released room appears in the open chat without reloading, and delivers messages.
  const entry = list.getByRole('link', { name: 'Turniere' });
  await entry.click();
  const conversation = tina.getByRole('region', { name: 'Gespräch' });
  await conversation.getByText('Noch keine Nachrichten. Schreib die erste!').waitFor();

  await admin.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Chat', exact: true }).click();
  await admin.getByRole('region', { name: 'Chats' }).getByRole('link', { name: 'Turniere' }).click();
  const field = admin.getByRole('textbox', { name: 'Nachricht an Turniere' });
  await field.fill('Anmeldung ist offen');
  await field.press('Enter');
  await conversation.getByRole('log').getByText('Anmeldung ist offen').waitFor();

  await openAdminArea(admin);
  await admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Chaträume' }).click();
  await choose('Turniere');
  await details('Turniere').getByRole('button', { name: 'Raum löschen' }).press('Enter');
  const remove = admin.getByRole('dialog', { name: 'Raum löschen' });
  await remove.getByText('mit 1 Nachricht endgültig löschen?').waitFor();
  await remove.getByRole('button', { name: 'Endgültig löschen' }).press('Enter');
  await remove.getByText('Der Raum wurde gelöscht, mit 1 Nachricht.').waitFor();

  await conversation.getByText('Du hast keinen Zugriff mehr auf diesen Raum.').waitFor();
  assert.equal(await entry.count(), 0);
});
