import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import { launchChromium } from '../fixtures/browser';
import { interactive } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Password').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Password').press('Enter')]);
}

const openFromSidebar = async (page: Page, name: string, url: string) => {
  await page.locator('.app-sidebar').waitFor();
  const link = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name, exact: true });
  await Promise.all([page.waitForURL(url), (await interactive(link)).click()]);
};

test('Tournament and programme appear in English, from creation to sign-up.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  await signIn(page, origin, 'Admin', 'Admin-Test-123');

  // The list and the form, reached through the sidebar; a rejected field is answered in English.
  await openFromSidebar(page, 'Tournaments', '**/tournaments');
  await page.getByText('No tournaments yet.').waitFor();
  await Promise.all([page.waitForURL('**/tournaments/new'), (await interactive(page.getByRole('link', { name: 'Create tournament' }).first())).click()]);
  await page.getByRole('heading', { name: 'Create tournament', level: 1 }).waitFor();
  const hour = 60 * 60 * 1000;
  await page.getByLabel('Title').fill('Mario Kart');
  await page.getByLabel('Maximum number of participants').fill('8');
  await page.getByLabel('Start', { exact: true }).fill(toBerlinLocalInput(new Date(Date.now() + 24 * hour)));
  await page.getByLabel('Registration deadline (optional)').fill(toBerlinLocalInput(new Date(Date.now() + 48 * hour)));
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'The registration deadline must not be after the start.' }).waitFor();
  await page.getByLabel('Registration deadline (optional)').fill('');
  await page.getByLabel('Info and rules (optional)').fill('Bring a **controller**.');
  await Promise.all([page.waitForURL(/\/tournaments\/\d+$/), page.getByRole('button', { name: 'Create', exact: true }).click()]);

  // The tournament: state, facts, tabs, registration and the participants.
  await page.getByRole('heading', { level: 1, name: 'Mario Kart' }).waitFor();
  await page.locator('.tournament-facts').getByText('Registration open').waitFor();
  await page.locator('.tournament-facts').getByText('Knockout').waitFor();
  assert.match(await page.locator('.tournament-facts').innerText(), /0\/8 participants/);
  assert.match(await page.locator('.tournament-facts').innerText(), /Starts /);
  await page.getByRole('heading', { name: 'Your registration' }).waitFor();
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await page.getByText("You're registered.").waitFor();
  await page.getByText(/You can withdraw until/).waitFor();
  const tabs = page.getByRole('navigation', { name: 'Tournament', exact: true });
  await Promise.all([page.waitForURL('**/participants'), tabs.getByRole('link', { name: 'Participants' }).click()]);
  await page.getByRole('region', { name: 'Participants' }).getByRole('link', { name: 'Admin' }).waitFor();
  await page.getByRole('region', { name: 'Participants' }).getByRole('button', { name: 'Actions: Admin' }).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove participant' });
  await dialog.getByText('Remove Admin from Mario Kart?').waitFor();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await tabs.getByRole('link', { name: 'Bracket' }).click();
  await page.getByText('Not drawn yet.').or(page.getByText('The draw happens as soon as registration is closed.')).waitFor();
  await page.getByRole('button', { name: 'Close registration' }).first().click();
  await page.getByRole('dialog', { name: 'Close registration' }).getByText('Close registration for Mario Kart now?').waitFor();
  await page.getByRole('dialog', { name: 'Close registration' }).getByRole('button', { name: 'Cancel' }).click();

  // The programme: the tournament next to an item of the organisers.
  await openFromSidebar(page, 'Schedule', '**/schedule');
  await page.getByRole('heading', { name: 'Schedule', level: 1 }).waitFor();
  await page.locator('.schedule-tournaments').getByRole('heading', { name: 'Tournaments', level: 3 }).waitFor();
  await page.locator('.schedule-rounds').getByText('Start', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Add schedule item' }).click();
  const create = page.getByRole('dialog', { name: 'Add schedule item' });
  await create.getByLabel('Title').fill('Pizza');
  await create.getByLabel('Start', { exact: true }).fill(toBerlinLocalInput(new Date(Date.now() + 2 * hour)));
  await create.getByRole('button', { name: 'Add', exact: true }).click();
  await create.getByText('The schedule item was added.').waitFor();
  await create.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('heading', { name: 'Pizza', level: 3 }).waitFor();
});
