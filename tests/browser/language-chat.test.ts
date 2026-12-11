import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { hashPassword } from '../../src/server/accounts/password';
import { launchChromium } from '../fixtures/browser';
import { openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Password').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Password').press('Enter')]);
}

test('Glocke, Chatliste und Gespräch erscheinen auf Englisch.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Password-Anna-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
    ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}')`);
  await installation.sql(`
    INSERT INTO direct_conversations (first_account_id, second_account_id)
      SELECT min(id), max(id) FROM accounts WHERE nickname IN ('Anna', 'Ben');
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
      SELECT a.id, c.id, gen_random_uuid(), 'Are you there?', clock_timestamp()
      FROM accounts a, direct_conversations c WHERE a.nickname = 'Ben';
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
      SELECT a.id, c.id, gen_random_uuid(), 'Pizza at seven', clock_timestamp()
      FROM accounts a, direct_conversations c WHERE a.nickname = 'Ben'`);
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Anna', 'Password-Anna-1');

  // The bell: label with the count, the sections and the entry of the unread conversation.
  await page.goto(`${origin}/`);
  const bell = page.getByRole('button', { name: 'Notifications, 1 new', exact: true });
  await bell.waitFor();
  await bell.press('Enter');
  const panel = page.locator('.notification-panel');
  await panel.getByRole('heading', { level: 2, name: 'Notifications' }).waitFor();
  await panel.getByRole('heading', { name: 'New', exact: true }).waitFor();
  await panel.getByRole('button', { name: 'Mark all as read' }).waitFor();
  assert.match(await panel.locator('.notification-entry').innerText(), /Ben\s+· 2 new messages\s+Pizza at seven/);
  assert.equal(await panel.locator('.notification-entry .visually-hidden').innerText(), ', unread');
  await page.keyboard.press('Escape');

  // The home page lists the unread chat.
  await page.getByRole('heading', { name: 'Unread chats' }).waitFor();

  // The chat through the navigation: list, search, favorites and the unread divider.
  await openSidebar(page);
  await Promise.all([
    page.waitForURL('**/chat'),
    page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Chat/ }).first().press('Enter'),
  ]);
  const list = page.locator('.chat-sidebar');
  await list.getByRole('heading', { level: 2, name: 'Chats' }).waitFor();
  await list.getByRole('button', { name: 'New chat' }).waitFor();
  await list.getByLabel('Search chats').fill('zzz');
  await list.getByText('No chats found for “zzz”.').waitFor();
  await list.getByLabel('Search chats').fill('');
  assert.match(await list.locator('.chat-entry', { hasText: 'Ben' }).innerText(), /Ben[\s\S]*Pizza at seven/);

  // The person search.
  await list.getByRole('button', { name: 'New chat' }).click();
  await list.getByRole('heading', { name: 'New chat' }).waitFor();
  await list.getByRole('listbox', { name: 'People' }).waitFor();
  await list.getByLabel('Search people').fill('zzz');
  await list.getByText('No people found.').waitFor();
  await list.getByRole('button', { name: 'Back' }).click();

  // The conversation: divider, composer, favorite, sending.
  await list.getByRole('link', { name: /Ben/ }).click();
  const conversation = page.getByRole('region', { name: 'Conversation' });
  await conversation.getByText('Connected', { exact: true }).waitFor();
  await conversation.getByText('New messages', { exact: true }).waitFor();
  await conversation.getByRole('log', { name: 'Messages in Ben' }).waitFor();
  await conversation.getByRole('button', { name: 'Add to favorites' }).first().waitFor();
  await page.getByLabel('Message to Ben').fill('Coming');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await conversation.getByText('Coming').waitFor();
  await list.getByText('You: Coming').waitFor();
  await conversation.getByRole('button', { name: 'Add to favorites' }).first().click();
  await list.getByRole('heading', { name: 'Favorites' }).waitFor();
  await list.getByRole('heading', { name: 'All chats' }).count();

  // A server message comes in the language of the request.
  const unknown = await page.goto(`${origin}/chat/direct/999999`);
  assert.equal(unknown?.status(), 404);
  await page.getByText('This chat does not exist or you do not have access.').waitFor();
  const history = await page.request.get(`${origin}/chat/rooms/999999/messages`, { headers: { 'Accept-Language': 'en-US' } });
  assert.equal(history.status(), 404);
  assert.equal((await history.json() as { error: string }).error, 'This chat does not exist or you do not have access.');
});
