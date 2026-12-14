import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import { hashPassword } from '../../src/server/accounts/password';
import { interactive, openSidebar } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

const openTournaments = async (page: Page) => {
  await openSidebar(page);
  const link = page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Turniere', exact: true });
  await Promise.all([page.waitForURL('**/tournaments'), (await interactive(link)).click()]);
};

test('A tournament created through the sidebar accepts a sign-up that appears without reloading.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Turnier-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Tina';
  `);
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await launchChromium({ executablePath });
  t.after(() => browser.close());
  const open = async (nickname: string, password: string, width = 1280) => {
    const page = await (await browser.newContext({ viewport: { width, height: 800 } })).newPage();
    await signIn(page, origin, nickname, password);
    return page;
  };

  const admin = await open('Admin', 'Admin-Test-123');
  await openTournaments(admin);
  await admin.getByText('Noch keine Turniere.').waitFor();
  await Promise.all([
    admin.waitForURL('**/tournaments/new'),
    (await interactive(admin.getByRole('link', { name: 'Turnier anlegen' }).first())).click(),
  ]);

  const hour = 60 * 60 * 1000;
  await (await interactive(admin.getByRole('button', { name: 'Anlegen', exact: true }))).waitFor();
  await admin.getByLabel('Titel').fill('Mario Kart');
  await admin.getByLabel('Höchstzahl der Teilnehmer').fill('8');
  await admin.getByLabel('Beginn').fill(toBerlinLocalInput(new Date(Date.now() + 24 * hour)));
  // A deadline after the start is refused at its field.
  await admin.getByLabel('Anmeldeschluss (optional)').fill(toBerlinLocalInput(new Date(Date.now() + 48 * hour)));
  await admin.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await admin.getByRole('alert').filter({ hasText: 'Der Anmeldeschluss darf nicht nach dem Beginn liegen.' }).waitFor();
  assert.equal(await admin.getByLabel('Anmeldeschluss (optional)').getAttribute('aria-invalid'), 'true');
  await admin.getByLabel('Anmeldeschluss (optional)').fill('');
  await admin.getByLabel('Infos und Regeln (optional)').fill('Bringt **Controller** mit.');
  await Promise.all([
    admin.waitForURL(/\/tournaments\/\d+$/),
    admin.getByRole('button', { name: 'Anlegen', exact: true }).click(),
  ]);
  await admin.getByRole('heading', { level: 1, name: 'Mario Kart' }).waitFor();
  await admin.getByText('Controller').waitFor();
  const tabs = admin.getByRole('navigation', { name: 'Turnier', exact: true });
  await Promise.all([admin.waitForURL('**/participants'), tabs.getByRole('link', { name: 'Teilnehmer' }).click()]);
  await admin.getByText('Noch niemand angemeldet.').waitFor();
  // A mark that a reload would remove.
  await admin.evaluate(() => { document.body.dataset.notReloaded = 'yes'; });

  // The second account reaches it through the sidebar too, on a narrow screen.
  const tina = await open('Tina', 'Passwort-Turnier-1', 390);
  await openTournaments(tina);
  assert.equal(await tina.getByRole('link', { name: 'Turnier anlegen' }).first().count(), 0);
  await Promise.all([tina.waitForURL(/\/tournaments\/\d+$/), tina.getByRole('link', { name: 'Mario Kart' }).click()]);
  assert.equal(await tina.getByRole('button', { name: 'Anmeldung schließen' }).count(), 0);
  await (await interactive(tina.getByRole('button', { name: 'Anmelden', exact: true }))).press('Enter');
  await tina.getByText('Du bist angemeldet.').waitFor();
  assert.ok(await tina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

  await admin.getByRole('region', { name: 'Teilnehmer' }).getByRole('link', { name: 'Tina' }).waitFor();
  assert.equal(await admin.evaluate(() => document.body.dataset.notReloaded), 'yes');

  // The leader removes her and takes her up again.
  await admin.getByRole('button', { name: 'Aktionen: Tina' }).click();
  await admin.getByRole('button', { name: 'Entfernen' }).click();
  await admin.getByRole('dialog', { name: 'Teilnehmer entfernen' }).getByRole('button', { name: 'Entfernen' }).click();
  await admin.getByText('Noch niemand angemeldet.').waitFor();
  await tina.getByRole('button', { name: 'Anmelden', exact: true }).waitFor();
  await admin.getByRole('button', { name: 'Teilnehmer aufnehmen' }).click();
  const dialog = admin.getByRole('dialog', { name: 'Teilnehmer aufnehmen' });
  await dialog.getByLabel('Personen suchen').fill('tin');
  await dialog.getByRole('button', { name: 'Tina aufnehmen' }).click();
  await dialog.getByText('Tina wurde aufgenommen.').waitFor();
  await dialog.getByRole('button', { name: 'Schließen' }).last().click();
  await tina.getByText('Du bist angemeldet.').waitFor();

  // Closing the registration reaches the open view of the participant.
  await admin.getByRole('button', { name: 'Anmeldung schließen' }).click();
  await admin.getByRole('dialog', { name: 'Anmeldung schließen' }).getByRole('button', { name: 'Anmeldung schließen' }).click();
  await tina.getByText('Die Anmeldung ist geschlossen.').first().waitFor();
  assert.equal(await tina.getByRole('button', { name: 'Abmelden', exact: true }).count(), 0);

  // Deleting leads back to the list.
  await admin.getByRole('button', { name: 'Aktionen: Mario Kart' }).click();
  await admin.getByRole('button', { name: 'Löschen' }).click();
  await Promise.all([
    admin.waitForURL('**/tournaments'),
    admin.getByRole('dialog', { name: 'Turnier löschen' }).getByRole('button', { name: 'Endgültig löschen' }).click(),
  ]);
  await admin.getByText('Noch keine Turniere.').waitFor();
  // An open view of the deleted tournament says so instead of offering its buttons.
  await tina.getByText('Dieses Turnier gibt es nicht mehr.').waitFor();
  assert.equal(await tina.getByRole('button', { name: 'Anmelden', exact: true }).count(), 0);
});
