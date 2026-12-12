import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import type { Route } from 'playwright';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openAdminArea } from '../fixtures/user-menu';

test('Ein Admin legt „Küche“ an, weist ihr per Tastatur ein Recht und ein Mitglied zu.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Koch', 'Karla', 'Koch', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, i.participant_group_id FROM accounts a CROSS JOIN installation i WHERE a.nickname = 'Koch'`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await Promise.all([
    page.waitForURL('**/admin/permissions'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Rechte' }).press('Enter'),
  ]);

  // The overview is the first tab; the admin group shows all rights instead of switches.
  const tabs = page.getByRole('navigation', { name: 'Rechte' });
  assert.equal(await tabs.getByRole('link', { name: 'Übersicht' }).getAttribute('aria-current'), 'page');
  const matrix = page.getByRole('table', { name: 'Globale Rechte je Gruppe' });
  assert.match(await matrix.getByRole('row', { name: /Admin/ }).innerText(), /Alle Rechte/);

  // The groups tab has its own address.
  await Promise.all([page.waitForURL('**/admin/permissions/groups'), tabs.getByRole('link', { name: 'Gruppen' }).press('Enter')]);

  // Create the group in the dialog with the keyboard only; „Gruppe öffnen“ puts it into the address.
  const open = page.getByRole('button', { name: 'Gruppe anlegen' });
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Gruppe anlegen' });
  await dialog.waitFor();
  await page.keyboard.type('Küche');
  await page.keyboard.press('Enter');
  await dialog.getByText('Die Gruppe wurde angelegt').waitFor();
  await dialog.getByRole('button', { name: 'Gruppe öffnen' }).press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('heading', { level: 3, name: 'Küche' }).waitFor();
  const groupId = await installation.sql(`SELECT id FROM groups WHERE name = 'Küche'`);
  assert.equal(new URL(page.url()).searchParams.get('group'), groupId);

  // Grant the right with the space key in the matrix of the overview tab.
  await Promise.all([page.waitForURL('**/admin/permissions'), tabs.getByRole('link', { name: 'Übersicht' }).press('Enter')]);
  const grant = matrix.getByRole('checkbox', { name: 'Küche: Ankündigungen veröffentlichen' });
  await grant.waitFor();
  assert.equal(await grant.isChecked(), false);
  await grant.focus();
  await page.keyboard.press('Space');
  await page.getByText('Die Freigabe für „Küche“ wurde gespeichert.').waitFor();
  assert.equal(await installation.sql(`SELECT string_agg(gg.action_key, ',') FROM group_grants gg JOIN groups g ON g.id = gg.group_id WHERE g.name = 'Küche'`), 'announcements.publish');

  // Add the member through the search field: typing and Enter are enough.
  await Promise.all([page.waitForURL('**/admin/permissions/groups'), tabs.getByRole('link', { name: 'Gruppen' }).press('Enter')]);
  await page.getByRole('link', { name: /^Küche/ }).press('Enter');
  await page.getByRole('heading', { level: 3, name: 'Küche' }).waitFor();
  await page.getByRole('button', { name: 'Mitglieder hinzufügen' }).press('Enter');
  const members = page.getByRole('dialog', { name: 'Mitglieder verwalten' });
  await members.waitFor();
  await members.getByLabel('Suche nach Name oder Nickname').fill('koch');
  assert.equal(await members.getByRole('row').count(), 2);
  await members.getByRole('button', { name: 'Hinzufügen: Koch' }).press('Enter');
  await members.getByText('Koch gehört jetzt zu „Küche“.').waitFor();
  assert.equal(await installation.sql(`SELECT count(*) FROM group_memberships m JOIN groups g ON g.id = m.group_id JOIN accounts a ON a.id = m.account_id WHERE g.name = 'Küche' AND a.nickname = 'Koch'`), '1');
  assert.match(await members.getByRole('row', { name: /Koch/ }).innerText(), /Mitglied/);
  await members.getByRole('button', { name: 'Entfernen: Koch' }).waitFor();
  await page.keyboard.press('Escape');
  await members.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Mitglieder hinzufügen' }).waitFor();
  await page.getByRole('heading', { level: 4, name: 'Mitglieder (1)' }).waitFor();

  // The state and the chosen group survive a reload.
  await page.reload();
  await page.getByRole('heading', { level: 3, name: 'Küche' }).waitFor();
  assert.equal(await page.getByRole('link', { name: /^Küche/ }).getAttribute('aria-current'), 'true');
  assert.match(await page.getByRole('list', { name: 'Gruppen' }).innerText(), /Küche\s+1 Mitglied/);
  await Promise.all([page.waitForURL('**/admin/permissions'), tabs.getByRole('link', { name: 'Übersicht' }).press('Enter')]);
  assert.equal(await matrix.getByRole('checkbox', { name: 'Küche: Ankündigungen veröffentlichen' }).isChecked(), true);
});

test('Beim Wechsel zwischen Gruppen springen weder Seitenhöhe noch Scrollposition; Mitgliederliste und Gruppenliste scrollen für sich.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO groups (name) VALUES ('Einzeln'), ('Viele');
    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    SELECT 'Mitglied' || n, 'Vorname' || n, 'Nachname' || n, '${hash}' FROM generate_series(1, 30) n;
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a, groups g WHERE g.name = 'Viele' AND a.nickname <> 'Admin';
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a, groups g WHERE g.name = 'Einzeln' AND a.nickname = 'Mitglied1'`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 700 } });

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await Promise.all([
    page.waitForURL('**/admin/permissions'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Rechte' }).press('Enter'),
  ]);
  await Promise.all([page.waitForURL('**/admin/permissions/groups'), page.getByRole('navigation', { name: 'Rechte' }).getByRole('link', { name: 'Gruppen' }).press('Enter')]);
  await page.waitForLoadState('networkidle');

  const measure = () => page.evaluate(() => ({
    scrollY: window.scrollY,
    height: document.documentElement.scrollHeight,
    panel: document.querySelector('.groups-workspace')!.getBoundingClientRect().height,
    pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
  }));
  // The groups fill the window, so the page itself never scrolls.
  const baseline = await measure();
  assert.equal(baseline.height, 700);
  assert.equal(baseline.pageOverflow, false);

  const groupList = page.getByRole('list', { name: 'Gruppen' });
  for (const name of ['Einzeln', 'Viele', 'Einzeln', 'Viele']) {
    await groupList.getByRole('link', { name: new RegExp(`^${name}`) }).click();
    await page.getByRole('heading', { level: 3, name }).waitFor();
    assert.deepEqual(await measure(), baseline, `${name}: page height or scroll position changed`);
  }

  // The chosen group is in the address, and a reload keeps it.
  const viele = await installation.sql(`SELECT id FROM groups WHERE name = 'Viele'`);
  assert.equal(new URL(page.url()).searchParams.get('group'), viele);
  await page.reload();
  await page.getByRole('heading', { level: 3, name: 'Viele' }).waitFor();
  assert.equal(await page.getByRole('link', { name: /^Viele/ }).getAttribute('aria-current'), 'true');

  // The member list scrolls inside its area and is reachable with the keyboard.
  const members = page.getByRole('list', { name: 'Mitglieder von Viele' });
  const sizes = await members.evaluate((element) => ({ client: element.clientHeight, scroll: element.scrollHeight }));
  assert.ok(sizes.scroll > sizes.client, 'the member list should overflow its area');
  const before = await measure();
  await members.focus();
  assert.equal(await members.evaluate((element) => element === document.activeElement), true);
  await page.keyboard.press('End');
  await page.waitForFunction(() => document.querySelector('.member-list')!.scrollTop > 0, undefined, { timeout: 3000 });
  assert.equal((await measure()).height, before.height);

  // The one-member group fits without scrolling and keeps the same area.
  await groupList.getByRole('link', { name: /^Einzeln/ }).click();
  await page.getByRole('heading', { level: 3, name: 'Einzeln' }).waitFor();
  assert.equal((await measure()).panel, before.panel);
});

test('Der Dialog „Mitglieder verwalten“ listet alle Konten sortier- und durchsuchbar; Mitglieder lassen sich dort entfernen.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await installation.sql(`INSERT INTO groups (name) VALUES ('Viele');
    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    SELECT 'Mitglied' || n, 'Vorname' || n, 'Nachname' || n, '${hash}' FROM generate_series(1, 30) n;
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Extern', 'Erika', 'Extern', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a, groups g WHERE g.name = 'Viele' AND a.nickname <> 'Admin' AND a.nickname <> 'Extern'`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await page.goto(`${origin}/admin/permissions/groups`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('list', { name: 'Gruppen' }).getByRole('link', { name: /^Viele/ }).click();
  await page.getByRole('heading', { level: 4, name: 'Mitglieder (30)' }).waitFor();

  // The member list uses the pane: far more than one member is visible without scrolling.
  const visibleMembers = await page.getByRole('list', { name: 'Mitglieder von Viele' }).evaluate((list) => {
    const box = list.getBoundingClientRect();
    return Array.from(list.children).filter((item) => item.getBoundingClientRect().bottom <= box.bottom).length;
  });
  assert.ok(visibleMembers >= 5, `only ${visibleMembers} members visible`);

  await page.getByRole('button', { name: 'Mitglieder hinzufügen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Mitglieder verwalten' });
  await dialog.waitFor();
  const rows = dialog.getByRole('row');
  assert.equal(await rows.count(), 1 + 32); // header, Admin, Extern and 30 members
  const firstNickname = () => rows.nth(1).getByRole('rowheader').innerText();
  const nicknameHeader = dialog.getByRole('columnheader', { name: /Nickname/ });

  // Ascending by nickname first, a second click reverses it; numbers sort by value.
  assert.equal(await nicknameHeader.getAttribute('aria-sort'), 'ascending');
  assert.equal(await firstNickname(), 'Admin');
  await nicknameHeader.getByRole('button').click();
  assert.equal(await nicknameHeader.getAttribute('aria-sort'), 'descending');
  assert.equal(await firstNickname(), 'Mitglied30');

  // Sorting by membership puts the members first or last.
  const memberHeader = dialog.getByRole('columnheader', { name: /Mitglied/ });
  await memberHeader.getByRole('button').click();
  assert.match(await rows.nth(1).innerText(), /Mitglied/);
  await memberHeader.getByRole('button').click();
  assert.equal(await memberHeader.getAttribute('aria-sort'), 'descending');
  assert.equal(await firstNickname(), 'Admin'); // non-members first, ties by nickname

  // Search narrows the table; a person without a match shows a notice.
  await dialog.getByLabel('Suche nach Name oder Nickname').fill('erika extern');
  assert.equal(await rows.count(), 2);
  await dialog.getByRole('button', { name: 'Hinzufügen: Extern' }).click();
  await dialog.getByText('Extern gehört jetzt zu „Viele“.').waitFor();
  await dialog.getByLabel('Suche nach Name oder Nickname').fill('gibt es nicht');
  await dialog.getByText('Kein Konto gefunden.').waitFor();
  await dialog.getByLabel('Suche nach Name oder Nickname').fill('mitglied30');
  await dialog.getByRole('button', { name: 'Entfernen: Mitglied30' }).click();
  await dialog.getByText('Mitglied30 wurde aus „Viele“ entfernt.').waitFor();
  assert.equal(await installation.sql(`SELECT count(*) FROM group_memberships m JOIN groups g ON g.id = m.group_id WHERE g.name = 'Viele'`), '30');

  await dialog.getByRole('button', { name: 'Schließen' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('heading', { level: 4, name: 'Mitglieder (30)' }).waitFor();
});

test('In der schmalen Ansicht öffnet die Gruppe als eigene Ansicht mit „Zurück“.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO groups (name) VALUES ('Küche')`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await page.goto(`${origin}/admin/permissions/groups`);
  await page.waitForLoadState('networkidle');

  // Without a chosen group only the list shows.
  const groupList = page.getByRole('list', { name: 'Gruppen' });
  await groupList.waitFor();
  assert.equal(await page.locator('h3#group-detail-title').isVisible(), false);

  await groupList.getByRole('link', { name: /^Küche/ }).click();
  await page.getByRole('heading', { level: 3, name: 'Küche' }).waitFor();
  assert.equal(await groupList.isVisible(), false);
  assert.equal(await page.getByRole('heading', { level: 3, name: 'Küche' }).evaluate((element) => element === document.activeElement), true);

  await page.getByRole('link', { name: 'Zurück' }).click();
  await groupList.waitFor();
  assert.equal(new URL(page.url()).search, '');
  assert.equal(await page.locator('h3#group-detail-title').isVisible(), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
});

test('Über Verwaltung → Rechte sieht der Admin, dass „Orga“ in „Orga intern“ schreibt, und erreicht die Raumverwaltung.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO chat_rooms (name) VALUES ('Orga intern');
    INSERT INTO chat_room_grants (room_id, group_id, access)
    SELECT r.id, g.id, 'write' FROM chat_rooms r, groups g WHERE r.name = 'Orga intern' AND g.name = 'Orga'`);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await Promise.all([
    page.waitForURL('**/admin/permissions'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Rechte' }).press('Enter'),
  ]);

  const grants = page.getByRole('table', { name: 'Freigaben je Gruppe' });
  const orga = grants.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Orga', exact: true }) });
  assert.deepEqual(await orga.getByRole('listitem').allInnerTexts(), ['Orga intern: Schreiben']);

  await Promise.all([
    page.waitForURL('**/admin/chat-rooms'),
    page.getByRole('link', { name: 'Freigaben unter „Chaträume“ ändern' }).press('Enter'),
  ]);
  await page.getByRole('list', { name: 'Chaträume' }).getByText('Orga: Schreiben').waitFor();
});

test('Scheitern zwei schnelle Klicks auf dasselbe Recht, zeigt das Kästchen wieder den gespeicherten Stand.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO groups (name) VALUES ('Küche')`);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await page.goto(`${origin}/admin/permissions`);

  // The saves are held back until both clicks happened.
  const held: Route[] = [];
  await page.route('**/admin/api/groups/*', (route) => { held.push(route); });
  const grant = page.getByRole('checkbox', { name: 'Küche: Ankündigungen veröffentlichen' });
  await grant.click();
  await grant.click();
  for (let saved = 0; saved < 2; saved++) {
    for (let attempt = 0; attempt < 50 && held.length <= saved; attempt++) await page.waitForTimeout(100);
    await held[saved]!.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Nicht gespeichert."}' });
  }
  await page.getByText('Nicht gespeichert.').waitFor();
  await page.waitForTimeout(500);
  assert.equal(await grant.isChecked(), false);
});
