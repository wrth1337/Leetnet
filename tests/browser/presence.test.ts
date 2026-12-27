import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openAdminArea } from '../fixtures/user-menu';

test('The green dot follows a sign-in and a closed tab after the wait and never shows with the setting off.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Zwei-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Anna', 'Anna', 'Arndt', '${hash}')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());

  async function signIn(page: Page, nickname: string, password: string) {
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill(password);
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
    await page.waitForLoadState('networkidle');
  }

  // The admin watches the participant list, reached through the administration.
  const watcher = await (await browser.newContext()).newPage();
  await signIn(watcher, 'Admin', 'Admin-Test-123');
  await Promise.all([watcher.waitForURL('**/admin/settings'), openAdminArea(watcher)]);
  await Promise.all([
    watcher.waitForURL('**/admin/participants'),
    watcher.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).click(),
  ]);
  const row = watcher.getByRole('list', { name: 'Teilnehmerkonten' }).getByRole('link', { name: /@Anna/ });
  const dot = row.getByRole('img', { name: 'Gerade online' });
  await row.waitFor();
  assert.equal(await dot.count(), 0);

  // Signing in shows the dot, closing the tab takes it away after the wait.
  const second = await browser.newContext();
  const annaPage = await second.newPage();
  await signIn(annaPage, 'Anna', 'Passwort-Zwei-1');
  await dot.waitFor({ timeout: 20_000 });
  await annaPage.close();
  await dot.waitFor({ state: 'detached', timeout: 20_000 });

  // With the setting off in "Mein Konto" the dot never appears.
  const again = await (await browser.newContext()).newPage();
  await signIn(again, 'Anna', 'Passwort-Zwei-1');
  const card = again.getByRole('region', { name: 'Online-Status' });
  await card.getByRole('switch', { name: 'Online-Status zeigen' }).click();
  await card.getByText('Du erscheinst für alle als nicht online.').waitFor();
  assert.equal(await installation.sql("SELECT show_online_status FROM accounts WHERE nickname = 'Anna'"), 'f');
  await dot.waitFor({ state: 'detached', timeout: 20_000 });
  await again.reload();
  // Nothing to wait for: longer than the dot takes to appear, as measured above.
  await sleep(8_000);
  assert.equal(await dot.count(), 0);
});
