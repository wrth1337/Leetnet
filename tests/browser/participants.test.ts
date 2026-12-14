import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive, openAdminArea } from '../fixtures/user-menu';

test('An admin creates an account through the dialog by keyboard and finds it in the list.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  const navigation = page.getByRole('navigation', { name: 'Verwaltung' });
  await Promise.all([page.waitForURL('**/admin/participants'), navigation.getByRole('link', { name: 'Teilnehmer' }).press('Enter')]);

  // Open the dialog with the keyboard only.
  const open = page.getByRole('button', { name: 'Teilnehmer anlegen' });
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Teilnehmer anlegen' });
  await dialog.waitFor();
  await dialog.getByLabel('Vorname').fill('Benjamin');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Wirth');
  await page.keyboard.press('Enter');

  // The result stays in the dialog: nickname and the one-time password.
  await dialog.getByText('Standardpasswort').waitFor();
  assert.equal(await dialog.locator('code').first().innerText(), 'BWirth');
  assert.match(await dialog.locator('code').nth(1).innerText(), /^[A-ZÄÖÜ][a-zäöüß]+[A-ZÄÖÜ][a-zäöüß]+\d{4}$/);

  // Escape closes the dialog and the focus returns to the button that opened it.
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await open.evaluate((element) => element === document.activeElement), true);

  // The new row appears and survives a search for the last name; the password is gone.
  const row = page.getByRole('list', { name: 'Teilnehmerkonten' }).getByRole('link', { name: /@BWirth/ });
  await row.waitFor();
  assert.match(await row.innerText(), /Benjamin Wirth/);
  await page.getByLabel('Suche nach Name oder Nickname').fill('wirth');
  assert.equal(await row.count(), 1);
  await page.getByLabel('Suche nach Name oder Nickname').fill('nichtvorhanden');
  await page.getByText('Keine Konten gefunden').waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal((await page.content()).includes('Standardpasswort'), false);
});

test('An admin opens an account in the detail panel, changes its groups there and filters the list by group and status.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash, status)
    SELECT v.nickname, v.first_name, v.last_name, a.password_hash, v.status
    FROM accounts a, (VALUES ('Tina', 'Tina', 'Berger', 'active'), ('Ehemalig', 'Erik', 'Ehemals', 'disabled'))
      AS v(nickname, first_name, last_name, status)
    WHERE a.nickname = 'Admin';
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
    INSERT INTO groups (name) VALUES ('Küche');
  `);
  const kitchen = () => installation.sql(`SELECT count(*) FROM group_memberships m
    JOIN groups g ON g.id = m.group_id JOIN accounts a ON a.id = m.account_id WHERE g.name = 'Küche' AND a.nickname = 'Tina'`);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const isFocused = (locator: Locator) => locator.evaluate((element) => element === document.activeElement);

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await Promise.all([
    page.waitForURL('**/admin/participants'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).press('Enter'),
  ]);

  // Choosing a row opens the panel, puts the account into the address and moves the focus into the panel.
  const list = page.getByRole('list', { name: 'Teilnehmerkonten' });
  const row = await interactive(list.getByRole('link', { name: /@Tina/ }));
  await row.press('Enter');
  const details = page.getByRole('complementary', { name: 'Details: Tina Berger' });
  const heading = details.getByRole('heading', { name: 'Tina Berger' });
  await heading.waitFor();
  assert.ok(await isFocused(heading));
  const id = await installation.sql(`SELECT id FROM accounts WHERE nickname = 'Tina'`);
  assert.equal(new URL(page.url()).searchParams.get('id'), id);
  assert.equal(await row.getAttribute('aria-current'), 'true');

  // Everybody stays in the default group; another group is added and removed right here.
  const groups = details.getByRole('list', { name: 'Gruppen von Tina' });
  assert.deepEqual(await groups.getByRole('listitem').allInnerTexts(), ['Teilnehmer']);
  assert.equal(await groups.getByRole('button').count(), 0);
  const add = details.getByRole('button', { name: 'Gruppe hinzufügen' });
  await add.press('Enter');
  await details.getByRole('button', { name: 'Küche', exact: true }).press('Enter');
  await details.getByText('Tina gehört jetzt zu „Küche“.').waitFor();
  assert.ok(await isFocused(add), 'the focus returns to the menu button');
  await groups.getByRole('button', { name: 'Aus Küche entfernen' }).waitFor();
  assert.equal(await kitchen(), '1');
  await row.getByText('Küche').waitFor();

  // The filters keep only members of the chosen group; status and group apply together.
  const filter = async (name: RegExp, option: string) => {
    await page.getByRole('button', { name }).press('Enter');
    await page.locator('.filter-menu').getByRole('button', { name: option, exact: true }).press('Enter');
  };
  await filter(/^Gruppe:/, 'Küche');
  await page.getByRole('button', { name: 'Gruppe: Küche' }).waitFor();
  assert.equal(await list.getByRole('listitem').count(), 1);
  await filter(/^Status:/, 'Deaktiviert');
  await page.getByText('Keine Konten gefunden.').waitFor();
  await filter(/^Gruppe:/, 'Alle');
  assert.deepEqual(await list.getByRole('link').evaluateAll((links) => links.map((link) => link.textContent!.includes('@Ehemalig'))), [true]);
  await filter(/^Status:/, 'Alle');

  // A reload keeps the chosen account; removing the group is saved as well.
  await page.reload();
  await heading.waitFor();
  await (await interactive(groups.getByRole('button', { name: 'Aus Küche entfernen' }))).press('Enter');
  await details.getByText('Tina wurde aus „Küche“ entfernt.').waitFor();
  assert.equal(await kitchen(), '0');
  assert.deepEqual(await groups.getByRole('listitem').allInnerTexts(), ['Teilnehmer']);

  // A disabled account gets no new groups, and the built-in admin can neither be disabled nor deleted.
  await list.getByRole('link', { name: /@Ehemalig/ }).click();
  const former = page.getByRole('complementary', { name: 'Details: Erik Ehemals' });
  await former.getByText('Deaktivierte Konten erhalten keine neuen Gruppen.').waitFor();
  assert.equal(await former.getByRole('button', { name: 'Gruppe hinzufügen' }).count(), 0);
  await former.getByRole('button', { name: 'Reaktivieren' }).waitFor();
  await list.getByRole('link', { name: /@Admin/ }).click();
  const admin = page.locator('.detail-panel').filter({ has: page.locator('code', { hasText: /^Admin$/ }) });
  await admin.getByRole('button', { name: 'Namen bearbeiten' }).waitFor();
  assert.deepEqual((await admin.locator('.detail-actions button').allInnerTexts()).map((text) => text.trim()), ['Namen bearbeiten', 'Platz bearbeiten']);
  assert.equal(await admin.getByRole('button', { name: 'Aus Admin entfernen' }).count(), 0);

  // Closing returns to the row; on a narrow screen the panel replaces the list.
  await admin.getByRole('button', { name: 'Schließen' }).press('Enter');
  await admin.waitFor({ state: 'detached' });
  assert.ok(await isFocused(list.getByRole('link', { name: /@Admin/ })));
  await page.setViewportSize({ width: 390, height: 844 });
  await row.click();
  await heading.waitFor();
  assert.equal(await list.isVisible(), false);
  await details.getByRole('link', { name: 'Zurück' }).press('Enter');
  await list.waitFor();
  assert.equal(new URL(page.url()).search, '');
  assert.ok(await isFocused(row));
});

test('If the response to creating or resetting does not arrive, the dialog says what to check and the list reloads.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await page.goto(`${origin}/admin/participants`);

  // The server carries the request out, only its answer gets lost.
  await page.route('**/admin/api/participants{,/*}', async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  await page.getByRole('button', { name: 'Teilnehmer anlegen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Teilnehmer anlegen' });
  await dialog.getByLabel('Vorname').fill('Tina');
  await dialog.getByLabel('Nachname').fill('Berger');
  await dialog.getByRole('button', { name: 'Anlegen' }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Prüfe die Teilnehmerliste, bevor du erneut anlegst.' }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('list', { name: 'Teilnehmerkonten' }).getByRole('link', { name: /@TBerger/ }).click();

  const hash = () => installation.sql(`SELECT password_hash FROM accounts WHERE nickname = 'TBerger'`);
  const before = await hash();
  await page.getByRole('button', { name: 'Passwort neu setzen' }).click();
  const reset = page.getByRole('dialog', { name: 'Passwort neu setzen' });
  await reset.getByRole('button', { name: 'Neues Passwort erzeugen' }).click();
  await reset.getByRole('alert').filter({ hasText: 'Erzeuge erneut ein neues Passwort.' }).waitFor();
  assert.notEqual(await hash(), before);
});

test('The row menu of an account offers the actions of its panel, on touch without hovering.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, status)
    SELECT 'Tina', 'Tina', 'Berger', password_hash, 'active' FROM accounts WHERE nickname = 'Admin'`);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await Promise.all([
    page.waitForURL('**/admin/participants'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Teilnehmer' }).press('Enter'),
  ]);

  const menu = await interactive(page.getByRole('button', { name: 'Aktionen: Tina Berger' }));
  assert.equal(await menu.evaluate((element) => getComputedStyle(element).opacity), '1');
  await menu.tap();
  await page.getByRole('button', { name: 'Namen bearbeiten' }).tap();
  await page.getByRole('dialog').getByLabel('Vorname').waitFor();
  // The menu does not open the panel of the row.
  assert.equal(new URL(page.url()).search, '');
});
