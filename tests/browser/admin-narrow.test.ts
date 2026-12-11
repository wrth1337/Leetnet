import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator, Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openAdminArea, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

const views = [
  { label: 'Einstellungen', path: 'settings' },
  { label: 'Teilnehmer', path: 'participants' },
  { label: 'Rechte', path: 'permissions' },
  { label: 'Chaträume', path: 'chat-rooms' },
  { label: 'Dateiablage', path: 'files' },
  { label: 'Seiten', path: 'pages' },
  { label: 'Ankündigungen', path: 'announcements' },
];

const isFocused = (locator: Locator) => locator.evaluate((element) => element === document.activeElement);

async function screenshot(page: Page, name: string) {
  if (!process.env.SCREENSHOT_DIR) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/${name}.png`, fullPage: true });
}

// Neither the page nor a table container scrolls sideways, and every control is inside the window.
async function expectFits(page: Page, where: string) {
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width) found.push('page scrolls horizontally');
    for (const box of document.querySelectorAll('.table-scroll, .member-table-scroll')) {
      if (box.scrollWidth > box.clientWidth) found.push(`table is ${box.scrollWidth - box.clientWidth}px too wide`);
    }
    for (const control of document.querySelectorAll('main a, main button, main input, main select')) {
      const rect = control.getBoundingClientRect();
      if (rect.width > 1 && (rect.left < 0 || rect.right > width)) found.push(`outside the window: ${control.textContent || control.ariaLabel}`);
    }
    return found;
  });
  assert.deepEqual(problems, [], where);
}

async function expectInWindow(page: Page, locator: Locator, where: string) {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize()!;
  assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height,
    `${where} leaves the window: ${JSON.stringify(box)}`);
}

async function openAdminView(page: Page, view: (typeof views)[number]) {
  await openSidebar(page);
  const link = page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: view.label, exact: true });
  await Promise.all([page.waitForURL(`**/admin/${view.path}`), link.press('Enter')]);
  await page.getByRole('heading', { level: 1, name: view.label }).waitFor();
}

test('Verwaltung und Kopfzeile passen in beiden Skins bei 390 px; Teilnehmeraktionen stehen im Detailpanel und sind per Tastatur erreichbar.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    UPDATE installation SET party_name = 'Northern LAN Party 2026';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
      VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}'),
             ('MSchmidtHohenstein', 'Maximiliane', 'Schmidt-Hohenstein', '${hash}');
    INSERT INTO groups (name) VALUES ('Küche'), ('Turnierleitung');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname <> 'Admin' AND g.name <> 'Admin';
    INSERT INTO chat_rooms (name) VALUES ('Turniere und Siegerehrung');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'write' FROM chat_rooms r, groups g WHERE NOT r.is_system AND g.name IN ('Küche', 'Turnierleitung');
    INSERT INTO pages (author_id, title, body, navigation_added_at)
      SELECT id, 'Netzwerk und Strom', 'Kabel und Steckdosen.', now() FROM accounts WHERE nickname = 'Admin';
    INSERT INTO pages (author_id, title, body, parent_id)
      SELECT a.id, 'Stromverteilung', 'Nur eine Leiste je Platz.', p.id FROM accounts a, pages p WHERE a.nickname = 'Admin';
    INSERT INTO announcements (author_id, title, body)
      SELECT id, 'Pizza bis 19 Uhr bestellen', 'Bestellung in der Küche abgeben.' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO announcements (author_id, title, body, withdrawn_at)
      SELECT id, 'Getränke am Eingang', 'Pfand nicht vergessen.', now() FROM accounts WHERE nickname = 'Admin';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });

  // Signed out there is nothing to put into a menu: no "Menü" button, and the LAN name is shown in full.
  const menu = page.getByRole('button', { name: 'Menü', exact: true });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(origin);
    await screenshot(page, `signed-out-${width}`);
    assert.equal(await menu.count(), 0, `menu button at ${width}px`);
    // A clamped line would add far more than the few pixels descenders do.
    assert.ok(await page.locator('.brand-name').evaluate((element) =>
      element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight + 4), `LAN name is cut off at ${width}px`);
    assert.equal(await page.getByRole('link', { name: 'Anmeldung' }).count(), 1);
    assert.equal(await page.getByRole('navigation', { name: 'Hauptnavigation' }).count(), width < 800 ? 0 : 1);
  }

  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  for (const skin of ['catppuccin-mocha', 'cs16']) {
    await installation.sql(`UPDATE accounts SET skin = '${skin}' WHERE nickname = 'Admin'`);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${origin}/account`);
      assert.equal(await page.locator('html').getAttribute('data-skin'), skin);
      await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
      for (const view of views) {
        const where = `${view.label}, ${skin}, ${width}px`;
        await openAdminView(page, view);
        await screenshot(page, `${view.path}-${skin}-${width}`);
        if (width < 800) await expectFits(page, where);
      }

      // Participants are a list; on narrow screens the chosen one takes its place.
      await openAdminView(page, views[1]!);
      const rows = page.getByRole('list', { name: 'Teilnehmerkonten' }).getByRole('link');
      assert.equal(await rows.count(), 3);
      await (await interactive(rows.filter({ hasText: '@MSchmidtHohenstein' }))).press('Enter');
      const details = page.getByRole('complementary', { name: 'Details: Maximiliane Schmidt-Hohenstein' });
      await details.waitFor();
      assert.equal(await rows.first().isVisible(), width >= 800);
      await expectFits(page, `participant details, ${skin}, ${width}px`);
      await screenshot(page, `participant-details-${skin}-${width}`);

      // The menu of the last page row is not clipped by the table and stays inside the window.
      await openAdminView(page, views[5]!);
      const lastRow = page.getByRole('table', { name: 'Seiten' }).locator('tbody tr').last();
      await (await interactive(lastRow.getByRole('button'))).focus();
      await page.keyboard.press('Enter');
      const list = lastRow.locator('.disclosure-list');
      await expectInWindow(page, list, `row menu, ${skin}, ${width}px`);
      assert.ok(await list.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 12));
      }), `row menu is covered, ${skin}, ${width}px`);
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/pages-menu-${skin}-${width}.png` });
      await page.keyboard.press('Escape');
    }

    // At 390 px the permission switches and the member dialog are cards as well.
    await openAdminView(page, views[2]!);
    await Promise.all([
      page.waitForURL('**/admin/permissions/groups'),
      page.getByRole('navigation', { name: 'Rechte' }).getByRole('link', { name: 'Gruppen' }).press('Enter'),
    ]);
    await page.getByRole('list', { name: 'Gruppen' }).getByRole('link', { name: /^Küche/ }).click();
    await page.getByRole('heading', { level: 3, name: 'Küche' }).waitFor();
    await expectFits(page, `group Küche, ${skin}`);
    await page.getByRole('button', { name: 'Mitglieder hinzufügen' }).press('Enter');
    const members = page.getByRole('dialog', { name: 'Mitglieder verwalten' });
    await members.getByRole('button', { name: 'Nickname' }).press('Enter'); // sorting stays available
    assert.equal((await members.locator('tbody th').first().innerText()).trim(), 'Tina');
    await expectFits(page, `member dialog, ${skin}`);
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/members-${skin}-390.png` });
    await page.keyboard.press('Escape');
  }

  // Verwaltung → Teilnehmer → an account → an action, by keyboard only.
  await page.goto(`${origin}/account`);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await openAdminView(page, views[1]!);
  const row = await interactive(page.getByRole('list', { name: 'Teilnehmerkonten' }).getByRole('link', { name: /@Tina/ }));
  await page.getByRole('button', { name: 'Teilnehmer anlegen' }).focus();
  for (let step = 0; step < 12 && !await isFocused(row); step += 1) await page.keyboard.press('Tab');
  assert.ok(await isFocused(row), 'Tab does not reach Tina');
  await page.keyboard.press('Enter');
  const details = page.getByRole('complementary', { name: 'Details: Tina Teilnehmer' });
  await details.waitFor();
  const reset = details.getByRole('button', { name: 'Passwort neu setzen' });
  for (let step = 0; step < 12 && !await isFocused(reset); step += 1) await page.keyboard.press('Tab');
  assert.ok(await isFocused(reset), 'Tab does not reach the actions of Tina');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Passwort neu setzen' });
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await isFocused(reset), 'focus does not return to the action');
});
