import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

async function signIn(page: Page, origin: string, nickname: string, password: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill(nickname);
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
}

test('Voting in a poll: one answer, several answers, a changed vote, live counts and the end.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Tina', 'Tina', 'Teilnehmer', '${hash}'), ('Paul', 'Paul', 'Pixel', '${hash}');
    INSERT INTO announcements (author_id, title, body) SELECT id, t, 'Text' FROM accounts, (VALUES ('Abendessen'), ('Spiele'), ('Vorbei')) AS x(t) WHERE nickname = 'Admin';
    INSERT INTO announcement_polls (announcement_id, question, multiple_choice, ends_at)
    SELECT id, CASE title WHEN 'Abendessen' THEN 'Was essen wir?' WHEN 'Spiele' THEN 'Was spielen wir?' ELSE 'Wer kommt?' END,
           title = 'Spiele', CASE title WHEN 'Vorbei' THEN CURRENT_TIMESTAMP - interval '1 hour' END FROM announcements;
    INSERT INTO announcement_poll_options (announcement_id, position, label)
    SELECT n.id, o.position, o.label FROM announcements n, (VALUES (0, 'Pizza', 'Abendessen'), (1, 'Nudeln', 'Abendessen'),
      (0, 'CS', 'Spiele'), (1, 'Age', 'Spiele'), (2, 'Quake', 'Spiele'), (0, 'Ich', 'Vorbei'), (1, 'Du', 'Vorbei')) AS o(position, label, title) WHERE o.title = n.title;
    INSERT INTO announcement_poll_votes (announcement_id, option_id, account_id)
    SELECT o.announcement_id, o.id, a.id FROM announcement_poll_options o, accounts a WHERE o.label = 'Ich' AND a.nickname = 'Paul';
  `);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const open = async (nickname: string, password: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await signIn(page, origin, nickname, password);
    return page;
  };
  const tina = await open('Tina', 'Passwort-Test-1');
  const paul = await open('Paul', 'Passwort-Test-1');

  // The home page only names the poll with the number of people; the link leads to the announcement.
  await tina.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Start' }).click();
  await tina.getByRole('link', { name: 'Umfrage · 0 Stimmen' }).first().waitFor();
  await tina.getByRole('link', { name: 'Umfrage · 1 Stimme' }).click();
  await tina.getByRole('heading', { name: 'Wer kommt?' }).waitFor();

  // An ended poll has no ballot and shows the result to someone who did not vote, the votes of others unnamed.
  assert.equal(await tina.getByRole('button', { name: 'Abstimmen' }).count(), 0);
  await tina.getByText('Die Umfrage ist beendet.').waitFor();
  await tina.getByRole('list', { name: 'Ergebnis' }).getByText('Ich').waitFor();
  assert.match(await tina.getByRole('list', { name: 'Ergebnis' }).innerText(), /1 · 100 %/);
  assert.equal(await tina.getByText('Paul').count(), 0);

  // A single answer: no result before the own vote, then bars, and the vote can be changed.
  await tina.goto(`${origin}/announcements`);
  await tina.getByRole('link', { name: 'Abendessen' }).click();
  await tina.getByRole('heading', { name: 'Was essen wir?' }).waitFor();
  assert.equal(await tina.getByRole('list', { name: 'Ergebnis' }).count(), 0);
  await tina.getByText('Das Ergebnis siehst du, sobald du abgestimmt hast.').waitFor();
  assert.equal(await tina.getByRole('button', { name: 'Abstimmen' }).isDisabled(), true);
  await tina.getByLabel('Pizza').check();
  assert.equal(await tina.getByLabel('Nudeln').isChecked(), false);
  await tina.getByRole('button', { name: 'Abstimmen' }).press('Enter');
  await tina.getByText('Deine Stimme ist gespeichert.').waitFor();
  const result = tina.getByRole('list', { name: 'Ergebnis' });
  assert.match(await result.innerText(), /Pizza\s+Deine Stimme\s+1 · 100 %/);
  await tina.getByLabel('Nudeln').check();
  await tina.getByRole('button', { name: 'Stimme ändern' }).press('Enter');
  await tina.locator('.result-bar[data-own]').getByText('Nudeln').waitFor();
  assert.match(await result.innerText(), /Nudeln\s+Deine Stimme\s+1 · 100 %/);
  assert.equal(await installation.sql('SELECT count(*) FROM announcement_poll_votes v JOIN announcement_poll_options o ON o.id = v.option_id WHERE o.label IN (\'Pizza\', \'Nudeln\')'), '1');

  // A second reader votes, and the first one's counts follow without a reload.
  await paul.goto(`${origin}/announcements`);
  await paul.getByRole('link', { name: 'Abendessen' }).click();
  await paul.getByLabel('Pizza').check();
  await paul.getByRole('button', { name: 'Abstimmen' }).press('Enter');
  await paul.getByText('Deine Stimme ist gespeichert.').waitFor();
  await tina.getByText('2 Personen haben abgestimmt').waitFor();
  assert.match(await result.innerText(), /Pizza\s+1 · 50 %/);

  // Several answers: checkboxes, and the shares are of the voters.
  await tina.goto(`${origin}/announcements`);
  await tina.getByRole('link', { name: 'Spiele' }).click();
  await tina.getByLabel('CS').check();
  await tina.getByLabel('Quake').check();
  await tina.getByRole('button', { name: 'Abstimmen' }).press('Enter');
  await tina.getByText('Deine Stimme ist gespeichert.').waitFor();
  const games = await tina.getByRole('list', { name: 'Ergebnis' }).innerText();
  assert.match(games, /CS\s+Deine Stimme\s+1 · 100 %/);
  assert.match(games, /Age\s+0 · 0 %/);
  assert.match(games, /Quake\s+Deine Stimme\s+1 · 100 %/);

  // The poll ends while the page is open: the vote is refused with a message and the result shows.
  await installation.sql("UPDATE announcement_polls SET ends_at = CURRENT_TIMESTAMP - interval '1 second' WHERE question = 'Was spielen wir?'");
  await tina.getByLabel('Age').check();
  await tina.getByRole('button', { name: 'Stimme ändern' }).press('Enter');
  await tina.getByText('Die Umfrage ist beendet.').first().waitFor();
  await tina.getByRole('button', { name: 'Stimme ändern' }).waitFor({ state: 'detached' });
  if (process.env.SCREENSHOT) await tina.screenshot({ path: process.env.SCREENSHOT, fullPage: true });
});
