import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { openAdminArea } from '../fixtures/user-menu';

test('A poll is added to an announcement in the editor, fixed by the first vote and closed from there.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage();

  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await Promise.all([
    page.waitForURL('**/admin/announcements'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Ankündigungen' }).press('Enter'),
  ]);
  await Promise.all([page.waitForURL('**/admin/announcements/new'), page.getByRole('link', { name: 'Ankündigung verfassen' }).press('Enter')]);
  await page.getByLabel('Titel').fill('Abendessen');
  await page.getByLabel('Text', { exact: true }).fill('Wir bestellen gemeinsam.');

  // Two answers to begin with, up to eight, and none can be removed below two.
  await page.getByRole('button', { name: 'Umfrage hinzufügen' }).press('Enter');
  await page.getByLabel('Frage').fill('Was essen wir?');
  assert.equal(await page.getByRole('button', { name: /Antwort \d entfernen/ }).count(), 0);
  await page.getByLabel('Antwort 1', { exact: true }).fill('Pizza');
  await page.getByLabel('Antwort 2', { exact: true }).fill('Nudeln');
  for (let answer = 3; answer <= 8; answer += 1) {
    await page.getByRole('button', { name: 'Antwort hinzufügen' }).press('Enter');
    await page.getByLabel(`Antwort ${answer}`, { exact: true }).fill(`Gericht ${answer}`);
  }
  assert.equal(await page.getByRole('button', { name: 'Antwort hinzufügen' }).count(), 0);
  await page.getByRole('button', { name: 'Antwort 8 entfernen' }).press('Enter');
  for (let answer = 3; answer <= 7; answer += 1) await page.getByRole('button', { name: 'Antwort 3 entfernen' }).press('Enter');
  assert.equal(await page.getByRole('button', { name: /Antwort \d entfernen/ }).count(), 0);
  await page.getByLabel('Mehrere Antworten erlaubt').check();

  // A single answer is refused by the server with a message; the editor keeps what was typed.
  await page.getByLabel('Antwort 2', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Speichern' }).press('Enter');
  await page.getByText('Eine Umfrage braucht zwei bis acht Antworten.').waitFor();
  assert.equal(await page.getByLabel('Frage').inputValue(), 'Was essen wir?');
  await page.getByLabel('Antwort 2', { exact: true }).fill('Nudeln');
  await page.getByRole('button', { name: 'Speichern' }).press('Enter');
  await page.getByText('Die Ankündigung ist gespeichert.').waitFor();

  // After a reload the poll is there; the answers can still change before a vote.
  await page.reload();
  assert.equal(await page.getByLabel('Frage').inputValue(), 'Was essen wir?');
  assert.equal(await page.getByLabel('Antwort 2', { exact: true }).inputValue(), 'Nudeln');
  assert.equal(await page.getByLabel('Mehrere Antworten erlaubt').isChecked(), true);
  await page.getByLabel('Ende (optional)').fill('2099-01-01T20:00');
  await page.getByRole('button', { name: 'Speichern' }).press('Enter');
  await page.getByText('Die Ankündigung ist gespeichert.').waitFor();

  // Once a vote exists, question and answers are text and only the end can change.
  await installation.sql(`
    INSERT INTO announcement_poll_votes (announcement_id, option_id, account_id)
    SELECT o.announcement_id, o.id, (SELECT id FROM accounts WHERE nickname = 'Admin') FROM announcement_poll_options o WHERE o.position = 0`);
  await page.reload();
  await page.getByText('Es hat schon jemand abgestimmt.').waitFor();
  assert.equal(await page.getByLabel('Frage').count(), 0);
  assert.equal(await page.getByText('Was essen wir?').count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Umfrage entfernen' }).count(), 0);
  await page.getByLabel('Ende (optional)').fill('2099-02-02T21:15');
  const close = page.getByRole('button', { name: 'Umfrage schließen' });
  assert.equal(await close.isDisabled(), true);
  await page.getByRole('button', { name: 'Speichern' }).press('Enter');
  await page.getByText('Die Ankündigung ist gespeichert.').waitFor();
  await close.press('Enter');
  await page.getByText('Die Umfrage ist beendet.').waitFor();
  assert.equal(await installation.sql('SELECT ends_at <= CURRENT_TIMESTAMP FROM announcement_polls'), 't');
  assert.equal(await installation.sql('SELECT count(*) FROM announcement_poll_votes'), '1');
  if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true });
});
