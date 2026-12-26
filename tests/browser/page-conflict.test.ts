import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openSidebar } from '../fixtures/user-menu';

test('A page saved by someone else in the meantime is never overwritten unnoticed and the own input stays.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Nova', 'Nova', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE a.nickname = 'Nova' AND (g.name = 'Teilnehmer' OR g.id IN (SELECT admin_group_id FROM installation));
    INSERT INTO pages (author_id, title, body, navigation_added_at)
    SELECT initial_admin_id, 'Hausordnung', 'Ruhe ab 23 Uhr.', CURRENT_TIMESTAMP FROM installation;
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const stored = () => installation.sql(`SELECT title || '|' || body || '|' || version FROM pages`);

  // Both reach the editor through the menu and the button on the page.
  const openEditor = async (nickname: string, password: string): Promise<Page> => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill(password);
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
    await openSidebar(page);
    await Promise.all([page.waitForURL('**/pages/*'), page.getByRole('navigation', { name: 'Hauptnavigation' })
      .getByRole('link', { name: 'Hausordnung' }).press('Enter')]);
    await Promise.all([page.waitForURL('**/admin/pages/*/edit'),
      page.getByRole('main').getByRole('link', { name: 'Bearbeiten', exact: true }).press('Enter')]);
    return page;
  };
  const admin = await openEditor('Admin', 'Admin-Test-123');
  const nova = await openEditor('Nova', 'Passwort-Test-1');
  const save = (page: Page) => page.getByRole('button', { name: 'Speichern', exact: true }).press('Enter');
  const text = (page: Page) => page.locator('#content-body');
  const dialog = admin.getByRole('dialog', { name: /^Inzwischen von Nova um \d\d:\d\d geändert$/ });

  await text(nova).fill('Ruhe ab 22 Uhr.');
  await save(nova);
  await nova.getByText('Die Seite ist gespeichert.').waitFor();

  // The second save is refused, shows both versions and offers the safe action first.
  await text(admin).fill('Ruhe ab Mitternacht.');
  await save(admin);
  await dialog.waitFor();
  const newer = dialog.getByRole('group', { name: 'Neuere Fassung' });
  assert.match(await newer.innerText(), /Ruhe ab 22 Uhr\./);
  assert.match(await dialog.getByRole('group', { name: 'Deine Fassung' }).innerText(), /Ruhe ab Mitternacht\./);
  const load = dialog.getByRole('button', { name: 'Neuere Fassung laden' });
  assert.equal(await load.evaluate((element) => element === document.activeElement), true);
  assert.equal(await stored(), 'Hausordnung|Ruhe ab 22 Uhr.|2');

  // Escape keeps the input, and saving again asks again.
  await admin.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await text(admin).inputValue(), 'Ruhe ab Mitternacht.');
  await admin.getByRole('alert').filter({ hasText: 'Es wurde nichts überschrieben.' }).waitFor();
  await save(admin);
  await dialog.waitFor();

  // Loading the newer version keeps what was typed next to it.
  await load.press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await text(admin).inputValue(), 'Ruhe ab 22 Uhr.');
  const kept = admin.getByRole('region', { name: 'Deine Eingabe' });
  assert.equal(await kept.getByLabel('Text').inputValue(), 'Ruhe ab Mitternacht.');
  assert.equal(await kept.evaluate((element) => element === document.activeElement), true);
  // Leaving would lose the kept input, so the editor asks.
  await admin.getByRole('button', { name: 'Abbrechen' }).press('Enter');
  const discard = admin.getByRole('dialog', { name: 'Änderungen verwerfen?' });
  await discard.waitFor();
  await discard.getByRole('button', { name: 'Weiter bearbeiten' }).press('Enter');
  await kept.getByRole('button', { name: 'Ausblenden' }).press('Enter');
  await kept.waitFor({ state: 'hidden' });

  // A third save in between: the answer to "save anyway" is asked about again.
  await text(nova).fill('Ruhe ab 21 Uhr.');
  await save(nova);
  await nova.getByText('Die Seite ist gespeichert.').waitFor();
  await text(admin).fill('Ruhe ab Mitternacht.');
  await save(admin);
  await dialog.waitFor();
  await text(nova).fill('Ruhe ab 20 Uhr.');
  await save(nova);
  await nova.getByText('Die Seite ist gespeichert.').waitFor();
  await dialog.getByRole('button', { name: 'Trotzdem meine Fassung speichern' }).press('Enter');
  await newer.getByText('Ruhe ab 20 Uhr.').waitFor();

  // Narrow screens stack the versions without horizontal scrolling.
  await admin.setViewportSize({ width: 390, height: 844 });
  const [first, second] = [(await newer.boundingBox())!, (await dialog.getByRole('group', { name: 'Deine Fassung' }).boundingBox())!];
  assert.ok(second.y >= first.y + first.height);
  assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.ok(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth));

  await dialog.getByRole('button', { name: 'Trotzdem meine Fassung speichern' }).press('Enter');
  await admin.getByText('Die Seite ist gespeichert.').waitFor();
  assert.equal(await stored(), 'Hausordnung|Ruhe ab Mitternacht.|5');
  // The editor continues from the stored version.
  await text(admin).fill('Ruhe ab 1 Uhr.');
  await save(admin);
  await admin.getByText('Die Seite ist gespeichert.').waitFor();
  assert.equal(await stored(), 'Hausordnung|Ruhe ab 1 Uhr.|6');
});
