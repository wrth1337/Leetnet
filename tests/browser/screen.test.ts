import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Locator } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

// The duration of a slide in a new installation.
const slideMs = 15_000;

test('The projector view from the user menu: slides that follow changes and turn, no sidebar, toasts or pointer.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Leinwand');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'screen.view' FROM groups WHERE name = 'Leinwand';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Bea', 'Bea', 'Beamer', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'Bea' AND g.name = 'Leinwand';
  `);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const open = async (nickname: string, password: string) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    await page.goto(origin);
    await page.getByLabel('Nickname').fill(nickname);
    await page.getByLabel('Passwort').fill(password);
    await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
    return page;
  };
  const screen = await open('Bea', 'Passwort-Test-1');
  // The slides turn by the page's clock, which the test moves forward instead of waiting.
  await screen.clock.install();
  const turnTo = async (slide: Locator) => {
    for (let turns = 0; turns < 20; turns++) {
      // The next slide's timer is only set once this one has been rendered.
      if (await slide.waitFor({ timeout: 500 }).then(() => true, () => false)) return;
      await screen.clock.runFor(slideMs);
    }
    await slide.waitFor();
  };
  const admin = await open('Admin', 'Admin-Test-123');
  const post = async (path: string, form: Record<string, string>) =>
    assert.ok((await admin.request.post(`${origin}${path}`, { headers: { Origin: origin }, form })).ok(), path);

  await screen.getByRole('button', { name: 'Benutzermenü: Bea' }).click();
  await screen.getByRole('link', { name: 'Beamer-Ansicht' }).click();
  await screen.getByRole('heading', { name: 'LAN in Zahlen' }).waitFor();
  assert.equal(await screen.getByRole('navigation').count(), 0);
  // Bea and Admin are signed in, and Bea is the only participant: the admin does not count.
  const bar = screen.getByRole('list', { name: 'LAN-Zahlen' });
  await bar.getByText('2 online').waitFor({ timeout: 15_000 });
  assert.match(await bar.innerText(), /0\s*Nachrichten[\s\S]*1\s*Teilnehmer/);
  const tiles = screen.locator('.screen-tiles');
  assert.match(await tiles.innerText(), /gerade online[\s\S]*Chat-Nachrichten[\s\S]*Teilnehmer[\s\S]*geteilte Dateien[\s\S]*0 B/);

  // A new announcement appears without a reload and without a toast, although Bea is notified of it.
  await post('/announcements/create', { title: 'Pizza ist da', body: 'Im Foyer.' });
  await screen.getByRole('heading', { name: 'Pizza ist da' }).waitFor();
  assert.equal(await screen.locator('.notification-toast').count(), 0);

  // The programme joins as the first slide; after its time the next one follows.
  const soon = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }).format(soon);
  await post('/schedule/items', { title: 'Grillabend', startsAt: local.replace(' ', 'T'), endsAt: '', location: 'Hof', description: '' });
  await screen.getByRole('heading', { name: 'Grillabend' }).waitFor();
  await turnTo(screen.getByRole('heading', { name: 'Pizza ist da' }));

  // Without input pointer and controls disappear, and both come back.
  const main = screen.getByRole('main');
  const controls = screen.getByRole('group', { name: 'Bedienung der Beamer-Ansicht' });
  const opacity = () => controls.evaluate((element) => getComputedStyle(element).opacity);
  await screen.mouse.move(100, 100);
  await screen.locator('main.screen-idle').waitFor();
  assert.equal(await main.evaluate((element) => getComputedStyle(element).cursor), 'none');
  await screen.waitForFunction(() => getComputedStyle(document.querySelector('.screen-controls')!).opacity === '0');
  await screen.mouse.move(200, 200);
  await screen.waitForFunction(() => getComputedStyle(document.querySelector('.screen-controls')!).opacity === '1');
  assert.equal(await opacity(), '1');

  await screen.getByRole('button', { name: 'Vollbild' }).press('Enter');
  await screen.getByRole('button', { name: 'Vollbild verlassen' }).press('Enter');
  await screen.getByRole('button', { name: 'Vollbild', exact: true }).waitFor();

  // An open poll gets its own slide without any interim result, and leaves it when it ends.
  await installation.sql(`
    INSERT INTO announcement_polls (announcement_id, question) SELECT id, 'Welche Pizza?' FROM announcements WHERE title = 'Pizza ist da';
    INSERT INTO announcement_poll_options (announcement_id, position, label)
    SELECT p.announcement_id, v.position, v.label FROM announcement_polls p, (VALUES (0, 'Salami'), (1, 'Käse')) AS v(position, label);
  `);
  await post('/schedule/items', { title: 'Siegerehrung', startsAt: local.replace(' ', 'T'), endsAt: '', location: '', description: '' });
  await turnTo(screen.getByRole('heading', { name: 'Welche Pizza?' }));
  const pollSlide = screen.getByRole('region', { name: 'Offene Umfrage' });
  assert.match(await pollSlide.innerText(), /Salami[\s\S]*Käse[\s\S]*Noch keine Stimmen[\s\S]*unter Ankündigungen/);
  assert.doesNotMatch(await pollSlide.innerText(), /%/);
  await installation.sql(`UPDATE announcement_polls SET ends_at = CURRENT_TIMESTAMP`);
  await post('/schedule/items', { title: 'Abbau', startsAt: local.replace(' ', 'T'), endsAt: '', location: '', description: '' });
  await screen.getByRole('heading', { name: 'Welche Pizza?' }).waitFor({ state: 'detached' });

  // A running tournament gets a slide with its tree; an entered result appears without a reload.
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Carl', 'Carl', 'Gegner', '${hash}');
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, drawn_entries, started_at, created_by)
    SELECT 'Kicker-Cup', 'knockout', 2, CURRENT_TIMESTAMP - interval '1 hour', CURRENT_TIMESTAMP - interval '2 hours', 2,
      CURRENT_TIMESTAMP, id FROM accounts WHERE nickname = 'Admin';
    INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed)
    SELECT t.id, 'solo', a.id, CASE a.nickname WHEN 'Bea' THEN 1 ELSE 2 END FROM tournaments t, accounts a
    WHERE a.nickname IN ('Bea', 'Carl');
    INSERT INTO tournament_matches (tournament_id, round, position, home_entry_id, away_entry_id)
    SELECT t.id, 1, 0, h.id, g.id FROM tournaments t JOIN tournament_entries h ON h.tournament_id = t.id AND h.seed = 1
    JOIN tournament_entries g ON g.tournament_id = t.id AND g.seed = 2;
  `);
  await post('/schedule/items', { title: 'Pause', startsAt: local.replace(' ', 'T'), endsAt: '', location: '', description: '' });
  // The programme names the tournament too, so the slide is found by its own label.
  const tournamentSlide = screen.getByRole('region', { name: 'Turnier · Finale' });
  await turnTo(tournamentSlide);
  assert.match(await tournamentSlide.innerText(), /Bea[\s\S]*Carl/);
  const [id, matchId] = (await installation.sql(`SELECT tournament_id || ' ' || id FROM tournament_matches`)).split(' ');
  await post(`/tournaments/${id}/actions`, { intent: 'result', matchId: matchId!, homeScore: '3', awayScore: '1' });
  // The final was the last match: the tournament is over and its slide is gone.
  await screen.waitForFunction(async () => !(await (await fetch('/screen/data')).json()).tournaments.length);
  await tournamentSlide.waitFor({ state: 'detached' });
  // The result stays on the slide of the latest ones.
  const resultSlide = screen.getByRole('region', { name: 'Letzte Ergebnisse' });
  await turnTo(resultSlide);
  assert.match(await resultSlide.innerText(), /Bea[\s\S]*3:1[\s\S]*Carl[\s\S]*Kicker-Cup/);

  // Taking the right away ends the view with the next change.
  await installation.sql(`DELETE FROM group_grants WHERE action_key = 'screen.view'`);
  await post('/schedule/items', { title: 'Frühstück', startsAt: local.replace(' ', 'T'), endsAt: '', location: '', description: '' });
  await screen.getByRole('heading', { name: 'Kein Zugriff', exact: false }).waitFor();
});

test('Setting up the projector view in the administration: slides switched off, another duration and pages as slides.', async (t) => {
  const { installation, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`
    INSERT INTO pages (author_id, title, body)
    SELECT id, v.title, v.body FROM accounts, (VALUES ('WLAN', 'Netz **Halle**, siehe [Plan](/schedule)'), ('Zeltplatz', 'Hinter der Halle'))
      AS v(title, body) WHERE nickname = 'Admin';
  `);
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);

  await page.getByRole('link', { name: 'Verwaltung' }).first().click();
  await page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Beamer-Ansicht' }).click();
  const section = page.getByRole('region', { name: 'Beamer-Ansicht' });
  await section.getByRole('checkbox', { name: 'Folie „LAN in Zahlen“' }).uncheck();
  await section.getByRole('checkbox', { name: 'Leiste mit Zahlen unter den Folien' }).uncheck();
  await section.getByLabel('Anzeigedauer je Folie in Sekunden').fill('42');
  await section.getByRole('checkbox', { name: 'WLAN' }).check();
  await section.getByRole('checkbox', { name: 'Zeltplatz' }).check();
  await section.getByRole('button', { name: 'Speichern' }).click();
  await section.getByText('wurden gespeichert').waitFor();
  assert.equal(await section.getByRole('checkbox', { name: 'Folie „LAN in Zahlen“' }).isChecked(), false);
  assert.equal(await section.getByLabel('Anzeigedauer je Folie in Sekunden').inputValue(), '42');

  await page.clock.install();
  await page.getByRole('button', { name: 'Benutzermenü: Admin' }).click();
  await page.locator('a[href="/screen"]').click();
  const slide = page.getByRole('region', { name: 'Info' });
  await slide.getByRole('heading', { name: 'WLAN' }).waitFor();
  assert.match(await slide.innerText(), /Netz Halle, siehe Plan/);
  assert.equal(await slide.getByRole('link').count(), 0);
  assert.equal(await page.getByRole('list', { name: 'LAN-Zahlen' }).count(), 0);
  // The second page follows after the time of one slide.
  // The clock also runs on its own meanwhile, so the check stays well before the 42 seconds.
  await page.clock.runFor(30_000);
  assert.equal(await slide.getByRole('heading', { name: 'Zeltplatz' }).count(), 0);
  await page.clock.runFor(12_000);
  await slide.getByRole('heading', { name: 'Zeltplatz' }).waitFor();
});
