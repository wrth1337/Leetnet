import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import { hashPassword } from '../../src/server/accounts/password';
import { openRowMenu } from '../fixtures/row-menu';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

const openProgramme = async (page: Page) => {
  const link = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Programm', exact: true });
  await Promise.all([page.waitForURL('**/schedule'), (await interactive(link)).click()]);
};

test('A programme item created through the sidebar appears for others without reloading.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Plan-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Tina';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, password: string, width = 1280) => {
    const page = await (await browser.newContext({ viewport: { width, height: 800 } })).newPage();
    await signIn(page, origin, nickname, password);
    return page;
  };

  const tina = await open('Tina', 'Passwort-Plan-1');
  await openProgramme(tina);
  await tina.getByText('Kein Programm eingetragen.').waitFor();
  assert.equal(await tina.getByRole('button', { name: 'Programmpunkt anlegen' }).first().count(), 0);
  // A mark that a reload would remove.
  await tina.evaluate(() => { document.body.dataset.notReloaded = 'yes'; });

  const admin = await open('Admin', 'Admin-Test-123');
  await openProgramme(admin);
  await admin.getByText(/^Serverzeit:/).waitFor();
  await (await interactive(admin.getByRole('button', { name: 'Programmpunkt anlegen' }).first())).click();
  const dialog = admin.getByRole('dialog', { name: 'Programmpunkt anlegen' });
  await dialog.getByLabel('Titel').fill('Pizza');
  // Started half an hour ago, so it is running now.
  const hour = 60 * 60 * 1000;
  const start = toBerlinLocalInput(new Date(Date.now() - hour / 2));
  await dialog.getByLabel('Beginn').fill(start);
  await dialog.getByLabel('Ende (optional)').fill(toBerlinLocalInput(new Date(Date.now() - hour)));
  await dialog.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Das Ende darf nicht vor dem Beginn liegen.' }).waitFor();
  await dialog.getByLabel('Ende (optional)').fill(toBerlinLocalInput(new Date(Date.now() + hour)));
  await dialog.getByLabel('Ort (optional)').fill('Foyer');
  await dialog.getByLabel('Beschreibung (optional)').fill('Mit **Salat**.');
  await dialog.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await dialog.getByRole('button', { name: 'Schließen' }).click();

  const entry = tina.getByRole('listitem').filter({ has: tina.getByRole('heading', { name: 'Pizza' }) });
  await entry.getByText('Läuft').waitFor();
  await entry.getByText('Foyer').waitFor();
  assert.equal(await entry.getByRole('button').count(), 0);

  // Moving it arrives as well, and it is past then.
  await openRowMenu(admin, 'Pizza');
  await admin.getByRole('button', { name: 'Bearbeiten' }).click();
  const editor = admin.getByRole('dialog', { name: 'Programmpunkt bearbeiten' });
  assert.equal(await editor.getByLabel('Beginn').inputValue(), start);
  await editor.getByLabel('Titel').fill('Nudeln');
  await editor.getByLabel('Beginn').fill(toBerlinLocalInput(new Date(Date.now() - 3 * hour)));
  await editor.getByLabel('Ende (optional)').fill(toBerlinLocalInput(new Date(Date.now() - 2 * hour)));
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await editor.getByRole('button', { name: 'Schließen' }).click();
  await tina.getByRole('heading', { name: 'Nudeln' }).waitFor();
  assert.equal(await tina.getByText('Läuft').count(), 0);

  await openRowMenu(admin, 'Nudeln');
  await admin.getByRole('button', { name: 'Löschen' }).click();
  const confirm = admin.getByRole('dialog', { name: 'Programmpunkt löschen' });
  await confirm.getByRole('button', { name: 'Endgültig löschen' }).click();
  await confirm.getByRole('button', { name: 'Schließen' }).click();
  await tina.getByText('Kein Programm eingetragen.').waitFor();
  assert.equal(await tina.evaluate(() => document.body.dataset.notReloaded), 'yes');

  // The entry is in the menu on a narrow screen, too.
  const phone = await open('Tina', 'Passwort-Plan-1', 390);
  await openSidebar(phone);
  await openProgramme(phone);
  await phone.getByRole('heading', { name: 'Programm', level: 1 }).waitFor();
});
