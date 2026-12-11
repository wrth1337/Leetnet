import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openAdminArea } from '../fixtures/user-menu';
import { openRowMenu } from '../fixtures/row-menu';

test('Ein Admin nimmt „Netzwerk und Strom“ in die Navigation auf; die Seitenadresse bleibt nach dem Entfernen gültig.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  const longBody = `Steckdosen am Tisch. ${'x'.repeat(400)}`;
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Martina', 'Martina', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id) SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Martina' AND g.name = 'Teilnehmer';
    INSERT INTO pages (author_id, title, body) SELECT id, 'Netzwerk und Strom', '${longBody}' FROM accounts WHERE nickname = 'Martina';
  `);
  const pageId = await installation.sql("SELECT id FROM pages WHERE title = 'Netzwerk und Strom'");
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const signIn = async (page: Awaited<ReturnType<typeof browser.newPage>>, nickname: string, password: string) => {
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill(password);
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  };
  const menuEntry = (page: Awaited<ReturnType<typeof browser.newPage>>) =>
    page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Netzwerk und Strom' });

  // Admin: no important page on the home page yet, then add the menu entry.
  const admin = await browser.newPage();
  await signIn(admin, 'Admin', 'Admin-Test-123');
  await admin.goto(origin);
  const important = admin.getByRole('region', { name: 'Wichtige Seiten' });
  await important.getByText('Noch keine Seiten in der Navigation.').waitFor();
  assert.equal(await menuEntry(admin).count(), 0);

  await Promise.all([admin.waitForURL('**/admin/settings'), openAdminArea(admin)]);
  await Promise.all([
    admin.waitForURL('**/admin/pages'),
    admin.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Seiten' }).press('Enter'),
  ]);
  await openRowMenu(admin, 'Netzwerk und Strom');
  await Promise.all([
    admin.waitForURL('**/admin/pages?navigation=saved*'),
    admin.getByRole('button', { name: /In Navigation aufnehmen/ }).press('Enter'),
  ]);
  assert.match(await admin.getByRole('status').innerText(), /Navigation wurde gespeichert/);
  assert.equal(await menuEntry(admin).count(), 1);

  await admin.goto(origin);
  assert.equal(await important.getByRole('link', { name: 'Netzwerk und Strom' }).count(), 1);

  // Participant: opens the page through the menu.
  const member = await browser.newPage();
  await signIn(member, 'Martina', 'Passwort-Test-1');
  await Promise.all([member.waitForURL(`**/pages/${pageId}`), menuEntry(member).press('Enter')]);
  assert.equal(await member.getByRole('heading', { name: 'Netzwerk und Strom', level: 1 }).count(), 1);
  assert.match(await member.locator('main').innerText(), /Steckdosen am Tisch/);
  assert.equal(await menuEntry(member).getAttribute('aria-current'), 'page');
  // The page title is the only h1. Without the publishing right even the author gets no edit button.
  const editButton = (page: Awaited<ReturnType<typeof browser.newPage>>) =>
    page.getByRole('main').getByRole('link', { name: 'Bearbeiten', exact: true });
  assert.deepEqual(await member.getByRole('heading', { level: 1 }).allInnerTexts(), ['Netzwerk und Strom']);
  assert.match(await member.locator('main').innerText(), /Zuletzt geändert am .+ · Autor: Martina/);
  assert.equal(await editButton(member).count(), 0);

  // With the right the author gets the button; an admin gets it for every page and lands in the admin editor.
  await installation.sql(`INSERT INTO group_grants (group_id, action_key)
    SELECT id, 'pages.publish' FROM groups WHERE name = 'Teilnehmer'`);
  await member.reload();
  assert.equal(await editButton(member).getAttribute('href'), `/pages/${pageId}/edit`);
  await admin.goto(origin);
  await Promise.all([admin.waitForURL(`**/pages/${pageId}`), menuEntry(admin).press('Enter')]);
  assert.equal(await editButton(admin).getAttribute('href'), `/admin/pages/${pageId}/edit`);
  await admin.goto(`${origin}/admin/pages`);

  // Admin removes the entry; the permanent address keeps working.
  await openRowMenu(admin, 'Netzwerk und Strom');
  await Promise.all([
    admin.waitForURL('**/admin/pages?navigation=saved*'),
    admin.getByRole('button', { name: /Aus Navigation entfernen/ }).press('Enter'),
  ]);
  assert.equal(await menuEntry(admin).count(), 0);
  await member.goto(origin);
  assert.equal(await menuEntry(member).count(), 0);
  await member.goto(`${origin}/pages/${pageId}`);
  assert.equal(await member.getByRole('heading', { name: 'Netzwerk und Strom', level: 1 }).count(), 1);
  assert.equal(await installation.sql(`SELECT navigation_added_at IS NULL FROM pages WHERE id = ${pageId}`), 't');
});
