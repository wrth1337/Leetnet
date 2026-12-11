import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { openAdminArea } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Nach dem ersten Speichern bleibt der Beitrag unter seiner Bearbeiten-Adresse geöffnet.', async (t) => {
  const { installation: { sql }, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await sql(`
    INSERT INTO groups (name) VALUES ('Redaktion');
    INSERT INTO group_grants (group_id, action_key)
      SELECT id, a.key FROM groups, (VALUES ('pages.publish'), ('announcements.publish')) a(key) WHERE name = 'Redaktion';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Martina', 'Martina', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Martina' AND g.name = 'Redaktion';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const signIn = async (nickname: string, password: string) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill(password);
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
    return page;
  };
  const editorWidth = async (page: Page) => (await page.locator('.content-editor').boundingBox())!.width;

  const member = await signIn('Martina', 'Passwort-Test-1');
  const widths: number[] = [];
  for (const { button, noun, newHeading, editHeading, collection } of [
    { button: 'Seite verfassen', noun: 'Die Seite', newHeading: 'Seite verfassen', editHeading: 'Seite bearbeiten', collection: 'pages' },
    {
      button: 'Ankündigung verfassen', noun: 'Die Ankündigung', newHeading: 'Ankündigung verfassen',
      editHeading: 'Ankündigung bearbeiten', collection: 'announcements',
    },
  ]) {
    await member.goto(origin);
    await Promise.all([member.waitForURL(`**/${collection}/new`), member.getByRole('link', { name: button }).first().press('Enter')]);
    await member.getByRole('heading', { name: newHeading }).waitFor();
    widths.push(await editorWidth(member));
    await member.getByLabel('Titel').fill('Netzwerk und Strom');
    await member.getByLabel('Text', { exact: true }).fill('Steckdosen am Tisch.');
    await member.getByRole('button', { name: 'Speichern' }).press('Enter');
    await member.getByText(`${noun} ist gespeichert.`).waitFor();
    await member.waitForURL(new RegExp(`/${collection}/\\d+/edit$`));
    await member.getByRole('heading', { name: editHeading }).waitFor();
    assert.match(await member.title(), new RegExp(`^${editHeading}`));
    const address = member.url();
    await member.reload();
    await member.getByRole('heading', { name: editHeading }).waitFor();
    assert.equal(member.url(), address);
    assert.equal(await member.getByLabel('Titel').inputValue(), 'Netzwerk und Strom');
    assert.equal(await member.getByLabel('Text', { exact: true }).inputValue(), 'Steckdosen am Tisch.');
  }
  assert.equal(await sql('SELECT count(*) FROM pages'), '1');
  assert.equal(await sql('SELECT count(*) FROM announcements'), '1');

  // The admin area keeps its own address, and its editor has the same width.
  const admin = await signIn('Admin', 'Admin-Test-123');
  await openAdminArea(admin);
  const navigation = admin.getByRole('navigation', { name: 'Verwaltung' });
  await Promise.all([admin.waitForURL('**/admin/pages'), navigation.getByRole('link', { name: 'Seiten' }).press('Enter')]);
  await Promise.all([admin.waitForURL('**/admin/pages/new'), admin.getByRole('link', { name: 'Neue Seite' }).press('Enter')]);
  // Its editor has a single head: the title of the editor below the way back to the list.
  const crumbs = admin.getByRole('navigation', { name: 'Brotkrumenpfad' });
  assert.deepEqual(await admin.getByRole('heading', { level: 1 }).allInnerTexts(), ['Seite verfassen']);
  assert.deepEqual(await crumbs.getByRole('listitem').allInnerTexts(), ['Verwaltung', 'Seiten', 'Seite verfassen']);
  assert.equal(await crumbs.getByRole('link', { name: 'Seiten' }).getAttribute('href'), '/admin/pages');
  const adminWidth = await editorWidth(admin);
  for (const width of widths) assert.ok(Math.abs(width - adminWidth) <= 1, `Editor ${width} px, Verwaltung ${adminWidth} px`);
  // On a wide screen the editor stops growing and stays in the middle.
  await admin.setViewportSize({ width: 1920, height: 900 });
  const [area, editor] = [(await admin.locator('.app-content').boundingBox())!, (await admin.locator('.content-editor').boundingBox())!];
  assert.equal(Math.round(editor.width), 960);
  assert.ok(Math.abs((editor.x - area.x) - (area.x + area.width - editor.x - editor.width)) <= 2);
  await admin.setViewportSize({ width: 1280, height: 800 });
  await admin.getByLabel('Titel').fill('Turniere');
  await admin.getByLabel('Text', { exact: true }).fill('Samstag ab 14 Uhr.');
  await admin.getByRole('button', { name: 'Speichern' }).press('Enter');
  await admin.waitForURL(/\/admin\/pages\/\d+\/edit$/);
  await admin.getByRole('heading', { name: 'Seite bearbeiten' }).waitFor();
  assert.deepEqual(await crumbs.getByRole('listitem').allInnerTexts(), ['Verwaltung', 'Seiten', 'Seite bearbeiten']);
  // A further save updates the same page.
  await admin.getByLabel('Titel').fill('Turnierplan');
  await admin.getByRole('button', { name: 'Speichern' }).press('Enter');
  await admin.getByText('Die Seite ist gespeichert.').waitFor();
  await admin.reload();
  assert.equal(await admin.getByLabel('Titel').inputValue(), 'Turnierplan');
  assert.equal(await sql('SELECT count(*) FROM pages'), '2');
});
