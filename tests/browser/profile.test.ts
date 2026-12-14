import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive, openAdminArea } from '../fixtures/user-menu';

test('The sender of a room message leads to the profile, from where a direct chat starts.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, seat)
    VALUES ('Tina', 'Tina', 'Berger', '${hash}', NULL), ('Max', 'Max', 'Muster', '${hash}', 'B12')`);
  await installation.sql(`INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin'`);
  const max = await installation.sql(`SELECT id FROM accounts WHERE nickname = 'Max'`);
  await installation.sql(`INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
    SELECT ${max}, min(id), gen_random_uuid(), 'Hat jemand ein Kabel?' FROM chat_rooms`);
  await installation.sql(`INSERT INTO announcements (author_id, title, body) VALUES (${max}, 'Pizza um 19 Uhr', 'An der Theke.')`);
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

  const page = await signedIn('Tina', 'Passwort-Test-1');
  const sidebar = page.locator('.app-sidebar');
  await Promise.all([page.waitForURL(`${origin}/chat`), sidebar.getByRole('link', { name: /^Chat/ }).click()]);
  const conversation = page.getByRole('region', { name: 'Gespräch' });
  const sender = conversation.getByRole('log').getByRole('link', { name: 'Max' });
  await (await interactive(sender)).press('Enter');
  await page.waitForURL(`${origin}/people/${max}`);
  const profile = page.getByRole('main');
  await profile.getByRole('heading', { level: 2, name: 'Max' }).waitFor();
  await profile.getByText('Max Muster').waitFor();
  await profile.getByText('Platz B12').waitFor();

  await Promise.all([
    page.waitForURL(`${origin}/chat/direct/${max}`),
    profile.getByRole('link', { name: 'Nachricht senden' }).press('Enter'),
  ]);
  const field = conversation.getByRole('textbox', { name: 'Nachricht an @Max' });
  await field.fill('Ich habe eins.');
  await field.press('Enter');
  await conversation.getByRole('log').getByText('Ich habe eins.').waitFor();
  await page.waitForFunction(() => !document.querySelector('.chat-message-sending'));
  assert.equal(await installation.sql(`SELECT count(*) FROM chat_messages WHERE body = 'Ich habe eins.' AND conversation_id IS NOT NULL`), '1');

  // The head of the conversation names the partner and leads back to the profile.
  await Promise.all([
    page.waitForURL(`${origin}/people/${max}`),
    conversation.getByRole('heading', { level: 2 }).getByRole('link', { name: 'Max' }).click(),
  ]);

  // On the home page the title link covers the whole row; the author's name above it still leads to the profile.
  await Promise.all([page.waitForURL(`${origin}/`), sidebar.getByRole('link', { name: 'Startseite', exact: true }).click()]);
  await Promise.all([
    page.waitForURL(`${origin}/people/${max}`),
    page.getByRole('main').getByRole('listitem').filter({ hasText: 'Pizza um 19 Uhr' }).getByRole('link', { name: 'Max' }).click(),
  ]);

  // The participant administration leads there from the detail panel.
  const admin = await signedIn('Admin', 'Admin-Test-123');
  await Promise.all([admin.waitForURL('**/admin/settings'), openAdminArea(admin)]);
  await Promise.all([
    admin.waitForURL('**/admin/participants'),
    admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).press('Enter'),
  ]);
  await (await interactive(admin.getByRole('list', { name: 'Teilnehmerkonten' }).getByRole('link', { name: /@Max/ }))).press('Enter');
  await Promise.all([
    admin.waitForURL(`${origin}/people/${max}`),
    admin.getByRole('complementary', { name: 'Details: Max Muster' }).getByRole('link', { name: 'Profil ansehen' }).press('Enter'),
  ]);
});
