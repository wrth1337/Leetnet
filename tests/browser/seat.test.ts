import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive, openAdminArea, openUserMenuEntry } from '../fixtures/user-menu';

test('Participant and admin maintain the seat; the participant list marks duplicates, the person search names it.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Tina', 'Tina', 'Berger', '${hash}'), ('Max', 'Max', 'Muster', '${hash}')`);
  await installation.sql(`INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin'`);
  const seatOf = (nickname: string) => installation.sql(`SELECT coalesce(seat, '-') FROM accounts WHERE nickname = '${nickname}'`);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());

  async function signedIn(nickname: string, password: string) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill(password);
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
    return page;
  }

  // The participant: user menu -> "My account", by keyboard.
  const page = await signedIn('Tina', 'Passwort-Test-1');
  await Promise.all([page.waitForURL('**/account'), openUserMenuEntry(page, 'Mein Konto')]);
  await page.waitForLoadState('networkidle');
  const card = page.getByRole('region', { name: 'Profil', exact: true });
  const field = card.getByLabel('Platz (optional)');
  await interactive(card.getByRole('button', { name: 'Platz speichern' }));
  await field.fill(' B12 ');
  await field.press('Enter');
  await card.getByText('Dein Platz ist jetzt B12.').waitFor();
  assert.equal(await field.inputValue(), 'B12');
  assert.equal(await seatOf('Tina'), 'B12');
  await page.reload();
  assert.equal(await field.inputValue(), 'B12');

  // The admin: Administration -> Participants, the detail panel of another account.
  const admin = await signedIn('Admin', 'Admin-Test-123');
  await Promise.all([admin.waitForURL('**/admin/settings'), openAdminArea(admin)]);
  await Promise.all([
    admin.waitForURL('**/admin/participants'),
    admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).press('Enter'),
  ]);
  const list = admin.getByRole('list', { name: 'Teilnehmerkonten' });
  const tina = list.getByRole('link', { name: /@Tina/ });
  await tina.getByText('Platz B12').waitFor();
  assert.equal(await list.getByText('doppelt').count(), 0);
  await (await interactive(list.getByRole('link', { name: /@Max/ }))).press('Enter');
  const details = admin.getByRole('complementary', { name: 'Details: Max Muster' });
  await details.getByRole('button', { name: 'Platz bearbeiten' }).press('Enter');
  const dialog = admin.getByRole('dialog', { name: 'Platz bearbeiten' });
  await dialog.getByLabel('Platz (optional)').fill('b12');
  await dialog.getByLabel('Platz (optional)').press('Enter');
  await dialog.getByText('Der Platz wurde gespeichert.').waitFor();
  await admin.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await seatOf('Max'), 'b12');

  // Both rows and the panel say that the seat is taken twice.
  await list.getByRole('link', { name: /@Max/ }).getByText('doppelt').waitFor();
  await tina.getByText('doppelt').waitFor();
  await details.getByText('doppelt').waitFor();

  // The person search of the chat names the seat next to the full name.
  await Promise.all([page.waitForURL('**/chat**'), page.locator('.app-sidebar').getByRole('link', { name: /^Chat/ }).click()]);
  await (await interactive(page.getByRole('button', { name: 'Neuer Chat' }))).press('Enter');
  await page.getByRole('option', { name: /Max Muster\s*· Platz b12/ }).waitFor();
});
