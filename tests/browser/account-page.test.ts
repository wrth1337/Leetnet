import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { skins } from '../../src/domain/skins';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openUserMenuEntry } from '../fixtures/user-menu';

test('"My account" shows the profile card with the account ID and changes the nickname in the "Profile" card.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Zwei-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Zweiter', 'Zora', 'Zwei', '${hash}')`);
  await installation.sql(`INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Zweiter' AND g.name = 'Teilnehmer'`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  async function signIn(nickname: string, password: string) {
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill(password);
    await Promise.all([page.waitForNavigation(), page.getByLabel('Passwort').press('Enter')]);
  }

  // An ordinary participant: reached through the navigation, no admin marker or link.
  await signIn('Zweiter', 'Passwort-Zwei-1');
  // Without an earlier destination the sign-in leads to the home page.
  assert.equal(page.url(), `${origin}/`);
  await Promise.all([
    page.waitForURL('**/account'),
    openUserMenuEntry(page, 'Mein Konto'),
  ]);
  await page.waitForLoadState('networkidle'); // the cards need their client code before they can save
  const accountId = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Zweiter'");
  const profile = page.getByRole('region', { name: 'Zweiter' });
  assert.equal(await profile.locator('#account-id').innerText(), accountId);
  await profile.getByRole('button', { name: 'Konto-ID kopieren' }).press('Enter');
  await profile.getByRole('status').filter({ hasText: /Kopiert|Strg\+C/ }).waitFor();
  assert.equal(await profile.getByText('Zora Zwei').count(), 1);
  assert.equal(await profile.getByText('ZZ', { exact: true }).count(), 1);
  assert.deepEqual(await profile.getByRole('list', { name: 'Gruppen' }).getByRole('listitem').allInnerTexts(), ['Teilnehmer']);
  assert.equal(await profile.getByText('Admin', { exact: true }).count(), 0);
  assert.equal(await profile.getByRole('link', { name: 'Zur Verwaltung' }).count(), 0);
  for (const name of ['Profil', 'Darstellung', 'Sicherheit', 'Sitzung']) {
    assert.equal(await page.getByRole('region', { name, exact: true }).count(), 1, `card ${name}`);
  }

  // The nickname changes inside the card "Profil"; the message appears there.
  const card = page.getByRole('region', { name: 'Profil', exact: true });
  await card.getByLabel('Nickname').fill('Zora-Z');
  await card.getByLabel('Nickname').press('Enter');
  await card.getByText('Dein Nickname ist jetzt Zora-Z').waitFor();
  assert.equal(await installation.sql(`SELECT nickname FROM accounts WHERE id = ${accountId}`), 'Zora-Z');
  assert.equal(await page.getByRole('region', { name: 'Sicherheit' }).getByRole('status').count(), 0);

  // The two columns sit side by side on a wide screen and stack on a narrow one.
  const left = await page.getByRole('region', { name: 'Profil', exact: true }).boundingBox();
  const right = await page.getByRole('region', { name: 'Sicherheit' }).boundingBox();
  assert.ok(left && right && right.x > left.x + left.width - 1 && Math.abs(right.y - left.y) < 5);
  await page.setViewportSize({ width: 390, height: 900 });
  const narrowRight = await page.getByRole('region', { name: 'Sicherheit' }).boundingBox();
  const narrowLeft = await page.getByRole('region', { name: 'Profil', exact: true }).boundingBox();
  assert.ok(narrowLeft && narrowRight && narrowRight.y > narrowLeft.y && Math.abs(narrowRight.x - narrowLeft.x) < 5);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.setViewportSize({ width: 1280, height: 900 });

  // The skin choice applies at once and shows a preview per skin.
  assert.equal(await page.locator('.skin-preview').count(), skins.length);
  await page.getByLabel('CS 1.6').focus();
  await page.keyboard.press('Space');
  await page.getByRole('region', { name: 'Darstellung' }).getByText('Dein Skin wurde gespeichert').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.skin), 'cs16');
});

test('The built-in admin sees the admin mark, the link to the administration and a read-only nickname.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForNavigation(), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/account'), openUserMenuEntry(page, 'Mein Konto')]);

  const profile = page.getByRole('region', { name: 'Admin', exact: true }).first();
  assert.equal(await profile.locator('.badge').innerText(), 'Admin');
  assert.equal(await page.getByRole('region', { name: 'Profil', exact: true }).getByLabel('Nickname').isEditable(), false);
  await Promise.all([page.waitForURL('**/admin/settings'), profile.getByRole('link', { name: 'Zur Verwaltung' }).press('Enter')]);
});
