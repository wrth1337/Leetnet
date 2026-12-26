import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ScreenData } from '../../src/domain/screen';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('The projector view needs its right and hands out only what everyone may see.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Leinwand'), ('Küche');
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Bea', 'Bea', 'Beamer', '${hash}'), ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO accounts (nickname, first_name, last_name, password_hash, status)
    VALUES ('Weg', 'Weg', 'Gewesen', '${hash}', 'disabled');
    INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, removed_at)
    SELECT a.id, r.id, gen_random_uuid(), v.body, CASE WHEN v.body IS NULL THEN CURRENT_TIMESTAMP END
    FROM accounts a, (SELECT min(id) AS id FROM chat_rooms) r, (VALUES ('Hallo'), ('Moin'), (NULL)) AS v(body)
    WHERE a.nickname = 'Bea';
    INSERT INTO direct_conversations (first_account_id, second_account_id)
    SELECT least(b.id, g.id), greatest(b.id, g.id) FROM accounts b, accounts g WHERE b.nickname = 'Bea' AND g.nickname = 'Gast';
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body)
    SELECT a.id, c.id, gen_random_uuid(), 'Geheim' FROM accounts a, direct_conversations c WHERE a.nickname = 'Bea';
    INSERT INTO file_categories (name) VALUES ('Zählung');
    INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
    SELECT c.id, v.name, gen_random_uuid(), v.size, 'text/plain', sha256('x'), a.id
    FROM file_categories c, accounts a, (VALUES ('a.txt', 1000), ('b.txt', 500)) AS v(name, size)
    WHERE c.name = 'Zählung' AND a.nickname = 'Admin';
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'Bea' AND g.name = 'Leinwand';
    INSERT INTO announcements (author_id, title, body, created_at, withdrawn_at)
    SELECT a.id, v.title, '**Fett** und [Link](/schedule)', CURRENT_TIMESTAMP - v.age * interval '1 minute',
           CASE WHEN v.title = 'Zurückgezogen' THEN CURRENT_TIMESTAMP END
    FROM accounts a, (VALUES ('Alt', 40), ('Für alle', 30), ('Nur Küche', 20), ('Nur Leinwand', 10), ('Zurückgezogen', 5),
      ('Neu', 3), ('Neuer', 2)) AS v(title, age) WHERE a.nickname = 'Admin';
    INSERT INTO announcement_audience (announcement_id, group_id)
    SELECT n.id, g.id FROM announcements n, groups g
    WHERE (n.title = 'Nur Küche' AND g.name = 'Küche') OR (n.title = 'Nur Leinwand' AND g.name = 'Leinwand');
    INSERT INTO schedule_items (title, starts_at, ends_at, location, author_id)
    SELECT v.title, CURRENT_TIMESTAMP + v.from_now * interval '1 minute', CURRENT_TIMESTAMP + (v.from_now + 30) * interval '1 minute', 'Halle', a.id
    FROM accounts a, (VALUES ('Aufbau', -10), ('Grillabend', 60)) AS v(title, from_now) WHERE a.nickname = 'Admin';
  `);
  const cookieFor = async (nickname: string, password = 'Passwort-Test-1') =>
    (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [admin, bea, gast] = [await cookieFor('Admin', 'Admin-Test-123'), await cookieFor('Bea'), await cookieFor('Gast')];
  const get = (path: string, cookie: string) => request(path, { headers: { Cookie: cookie }, redirect: 'manual' });
  const post = (path: string, fields: Record<string, string>) =>
    request(path, { method: 'POST', redirect: 'manual', headers: { Cookie: admin, Origin: origin }, body: new URLSearchParams(fields) });
  const data = async (cookie: string) => {
    const response = await get('/screen/data', cookie);
    assert.equal(response.status, 200);
    return await response.json() as ScreenData;
  };

  for (const cookie of [bea, gast]) {
    assert.equal((await get('/screen', cookie)).status, 403);
    assert.equal((await get('/screen/data', cookie)).status, 403);
  }

  // The right is granted to a group like every other one.
  const group = await installation.sql(`SELECT id FROM groups WHERE name = 'Leinwand'`);
  assert.equal((await post(`/admin/api/groups/${group}`, { intent: 'grant', action: 'screen.view' })).status, 200);
  assert.equal((await get('/screen', bea)).status, 200);
  assert.equal((await get('/screen/data', gast)).status, 403);

  // Whoever asks: only the newest announcements that are addressed to everyone, even for an admin.
  for (const cookie of [bea, admin]) {
    const { announcements, programme, slideSeconds } = await data(cookie);
    assert.deepEqual(announcements.map(({ title }) => title), ['Neuer', 'Neu', 'Für alle']);
    assert.equal(announcements[0]!.excerpt, 'Fett und Link');
    assert.deepEqual([programme?.now?.titles, programme?.now?.more], [['Aufbau'], 0]);
    assert.equal(programme?.next?.title, 'Grillabend');
    assert.equal(slideSeconds, 15);
  }

  // Open polls of announcements for everyone, newest first, at most three; never a vote per answer. Ended ones, those of
  // withdrawn announcements and those for a group are left out.
  await installation.sql(`
    INSERT INTO announcement_polls (announcement_id, question, multiple_choice, ends_at)
    SELECT n.id, n.title || '?', false,
      CASE n.title WHEN 'Neu' THEN CURRENT_TIMESTAMP - interval '1 minute' WHEN 'Neuer' THEN CURRENT_TIMESTAMP + interval '1 day' END
    FROM announcements n;
    INSERT INTO announcement_poll_options (announcement_id, position, label)
    SELECT p.announcement_id, v.position, v.label FROM announcement_polls p, (VALUES (0, 'Ja'), (1, 'Nein')) AS v(position, label);
    INSERT INTO announcement_poll_votes (announcement_id, option_id, account_id)
    SELECT o.announcement_id, o.id, a.id FROM announcement_poll_options o JOIN announcements n ON n.id = o.announcement_id, accounts a
    WHERE n.title = 'Neuer' AND o.position = 0 AND a.nickname IN ('Bea', 'Gast');
  `);
  for (const cookie of [bea, admin]) {
    const { polls } = await data(cookie);
    assert.deepEqual(polls.map(({ question }) => question), ['Neuer?', 'Für alle?', 'Alt?']);
    assert.deepEqual(Object.keys(polls[0]!).sort(), ['endsLabel', 'id', 'options', 'question', 'voters']);
    assert.deepEqual([polls[0]!.options, polls[0]!.voters, polls[1]!.voters, polls[1]!.endsLabel], [['Ja', 'Nein'], 2, 0, null]);
    assert.ok(polls[0]!.endsLabel);
  }
  assert.equal((await post('/admin/api/features', { feature: 'polls', enabled: 'off' })).status, 200);
  assert.deepEqual((await data(bea)).polls, []);
  assert.equal((await post('/admin/api/features', { feature: 'polls', enabled: 'on' })).status, 200);

  // One slide per running tournament: nothing that is still open for registration, cancelled or finished.
  await installation.sql(`
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, drawn_entries, started_at, created_by)
    SELECT v.title, v.format, 8, CURRENT_TIMESTAMP + v.closes * interval '1 hour', CURRENT_TIMESTAMP + v.closes * interval '1 hour',
      CASE WHEN v.started THEN 2 END, CASE WHEN v.started THEN CURRENT_TIMESTAMP END, a.id
    FROM accounts a, (VALUES ('Baum', 'knockout', -1, true), ('Fertig', 'knockout', -1, true), ('Offen', 'knockout', 1, false)) AS v(title, format, closes, started)
    WHERE a.nickname = 'Admin';
    INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed)
    SELECT t.id, 'solo', a.id, row_number() OVER (PARTITION BY t.id ORDER BY a.id) FROM tournaments t, accounts a
    WHERE t.title IN ('Baum', 'Fertig') AND a.nickname IN ('Bea', 'Gast');
    INSERT INTO tournament_matches (tournament_id, round, position, home_entry_id, away_entry_id)
    SELECT t.id, 1, 0, h.id, g.id FROM tournaments t JOIN tournament_entries h ON h.tournament_id = t.id AND h.seed = 1
    JOIN tournament_entries g ON g.tournament_id = t.id AND g.seed = 2;
    UPDATE tournament_matches m SET home_score = 1, away_score = 0, decided_by = 1, decided_at = CURRENT_TIMESTAMP
    FROM tournaments t WHERE t.id = m.tournament_id AND t.title = 'Fertig';
    INSERT INTO tournaments (title, format, scoring, max_participants, starts_at, registration_closes_at, cancelled_at, created_by)
    SELECT v.title, 'leaderboard', 'points', NULL, CURRENT_TIMESTAMP + v.hours * interval '1 hour',
      CURRENT_TIMESTAMP + v.hours * interval '1 hour', CASE WHEN v.title = 'Abgesagt' THEN CURRENT_TIMESTAMP END, a.id
    FROM accounts a, (VALUES ('Rangliste', -1), ('Später', 1), ('Abgesagt', -1)) AS v(title, hours) WHERE a.nickname = 'Admin';
  `);
  const running = (await data(bea)).tournaments;
  assert.deepEqual(running.map(({ title, stage }) => [title, stage]), [['Baum', 'Finale'], ['Rangliste', 'Rangliste']]);
  const board = running[0]!.board;
  assert.ok(board.kind === 'tree');
  assert.deepEqual([board.rounds[0]!.matches[0]!.home.name, board.rounds[0]!.matches[0]!.away.name], ['Bea', 'Gast']);
  // The five results entered last, also of finished tournaments; no walkover and nothing of a cancelled one.
  await installation.sql(`
    INSERT INTO tournament_matches (tournament_id, round, position, home_entry_id, away_entry_id, home_score, away_score, walkover, decided_by, decided_at)
    SELECT t.id, 2, v.position, h.id, g.id, v.home, v.away, CASE WHEN v.home IS NULL THEN 'home' END, 1,
      CURRENT_TIMESTAMP - v.age * interval '1 minute'
    FROM (VALUES (0, 2, 3, 10), (1, 4, 5, 20), (2, 6, 7, 30), (3, 8, 9, 40), (4, 10, 11, 50), (5, NULL, NULL, 1)) AS v(position, home, away, age),
      tournaments t JOIN tournament_entries h ON h.tournament_id = t.id AND h.seed = 1
      JOIN tournament_entries g ON g.tournament_id = t.id AND g.seed = 2
    WHERE t.title = 'Fertig';
  `);
  const { results } = await data(bea);
  assert.deepEqual(results.map(({ tournament, home, away, homeScore, awayScore }) => [tournament, home, away, homeScore, awayScore]), [
    ['Fertig', 'Bea', 'Gast', 1, 0], ['Fertig', 'Bea', 'Gast', 2, 3], ['Fertig', 'Bea', 'Gast', 4, 5],
    ['Fertig', 'Bea', 'Gast', 6, 7], ['Fertig', 'Bea', 'Gast', 8, 9],
  ]);
  assert.ok(results[1]!.age);
  await installation.sql(`UPDATE tournaments SET cancelled_at = CURRENT_TIMESTAMP WHERE title = 'Fertig'`);
  assert.deepEqual((await data(bea)).results, []);
  await installation.sql(`UPDATE tournaments SET cancelled_at = NULL WHERE title = 'Fertig'`);
  assert.equal((await post('/admin/api/features', { feature: 'tournaments', enabled: 'off' })).status, 200);
  assert.deepEqual([(await data(bea)).tournaments, (await data(bea)).results], [[], []]);
  assert.equal((await post('/admin/api/features', { feature: 'tournaments', enabled: 'on' })).status, 200);

  // Totals only: room and direct messages without removed ones, active accounts without the built-in admin.
  const totals = { online: 0, messages: 3, participants: 2, files: { count: 2, bytes: 1500 } };
  assert.deepEqual((await data(bea)).figures, totals);
  // Counted at most once a minute, however often a projector asks.
  await installation.sql(`INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
    SELECT a.id, r.id, gen_random_uuid(), 'Später' FROM accounts a, (SELECT min(id) AS id FROM chat_rooms) r WHERE a.nickname = 'Bea'`);
  assert.deepEqual((await data(bea)).figures, totals);
  for (const feature of ['chat', 'files', 'presence']) {
    assert.equal((await post('/admin/api/features', { feature, enabled: 'off' })).status, 200);
  }
  assert.deepEqual((await data(bea)).figures, { online: null, messages: null, participants: 2, files: null });

  // Switched-off areas have no content, and the view itself can be switched off.
  assert.equal((await post('/admin/api/features', { feature: 'announcements', enabled: 'off' })).status, 200);
  assert.equal((await post('/admin/api/features', { feature: 'schedule', enabled: 'off' })).status, 200);
  const empty = await data(bea);
  assert.deepEqual([empty.announcements, empty.polls, empty.programme], [[], [], null]);
  assert.equal((await post('/admin/api/features', { feature: 'screen', enabled: 'off' })).status, 200);
  const off = await get('/screen/data', bea);
  assert.equal(off.status, 403);
  assert.equal(((await off.json()) as { reason: string }).reason, 'feature-off');
  assert.match(await (await get('/screen', bea)).text(), /Diese Funktion ist ausgeschaltet/);

  // Switched off, the view cannot be set up either. Then everything is switched on again.
  const offSave = await post('/admin/api/screen-settings', { seconds: '30', pageId: '' });
  assert.equal(offSave.status, 403);
  for (const feature of ['screen', 'chat', 'files', 'presence', 'announcements', 'schedule']) {
    assert.equal((await post('/admin/api/features', { feature, enabled: 'on' })).status, 200);
  }

  // Setting up: only admins, and only a page that everyone may read.
  await installation.sql(`
    INSERT INTO pages (author_id, title, body)
    SELECT a.id, v.title, 'Netz: LAN, Passwort: 1234' FROM accounts a, (VALUES ('WLAN'), ('Intern')) AS v(title)
    WHERE a.nickname = 'Admin';
    INSERT INTO page_readers (page_id, group_id)
    SELECT p.id, g.id FROM pages p, groups g WHERE p.title = 'Intern' AND g.name = 'Küche';
  `);
  const wlan = await installation.sql(`SELECT id FROM pages WHERE title = 'WLAN'`);
  const intern = await installation.sql(`SELECT id FROM pages WHERE title = 'Intern'`);
  const settings = (pages: string[], extra: Record<string, string> = {}) =>
    [...Object.entries({ announcements: 'on', seconds: '30', ...extra }), ...pages.map((id) => ['pageId', id])] as [string, string][];
  // Sends the stored version unless the fields carry one of their own.
  const save = async (fields: [string, string][]) => {
    const version: [string, string][] = fields.some(([name]) => name === 'version')
      ? [] : [['version', await installation.sql('SELECT screen_version FROM installation')]];
    const response = await request('/admin/api/screen-settings', {
      method: 'POST', headers: { Cookie: admin, Origin: origin }, body: new URLSearchParams([...fields, ...version]),
    });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  const denied = await request('/admin/api/screen-settings', {
    method: 'POST', redirect: 'manual', headers: { Cookie: bea, Origin: origin }, body: new URLSearchParams(settings([wlan])),
  });
  assert.equal(denied.status, 403);
  const rules = await installation.sql(`INSERT INTO pages (author_id, title, body)
    SELECT id, 'Regeln', 'Fair bleiben' FROM accounts WHERE nickname = 'Admin' RETURNING id`);
  // One unusable page rejects the whole selection.
  for (const fields of [settings([wlan, intern]), settings([wlan], { seconds: '2' }), settings([wlan, '999999'])]) {
    assert.equal((await save(fields)).status, 422);
  }
  assert.equal((await data(bea)).slideSeconds, 15);

  const chosen = settings([wlan, rules.split('\n', 1)[0]!]);
  assert.deepEqual((await save(chosen)).body, { result: 'saved', version: 2 });
  // Without the version nothing is compared, so nothing is saved.
  assert.equal((await save([...settings([wlan]), ['version', '']])).status, 422);
  // A form loaded before that save overwrites nothing and learns what is stored, unless it sends exactly that.
  const stale = await save([...settings([], { seconds: '60' }), ['version', '1']]);
  assert.equal(stale.status, 409);
  const { reason, version, changedBy, current } = stale.body;
  assert.deepEqual([reason, version, changedBy], ['version-conflict', 2, 'Admin']);
  assert.equal((current as { seconds: number }).seconds, 30);
  assert.deepEqual((await save([...chosen, ['version', '1']])).body, { result: 'saved', version: 2 });
  const set = await data(admin);
  assert.equal(set.slideSeconds, 30);
  assert.equal(set.announcements.length, 3);
  assert.deepEqual([set.programme, set.polls, set.figures, set.figuresSlide, set.bar], [null, [], null, false, false]);
  // Ordered by title, not by the order of the choice.
  assert.deepEqual(set.pages.map(({ title }) => title), ['Regeln', 'WLAN']);
  assert.equal(set.pages[1]!.body, 'Netz: LAN, Passwort: 1234');
  // The images of a chosen page come with it, and no others.
  assert.deepEqual(set.pages.map(({ images }) => images), [[], []]);
  await installation.sql(`INSERT INTO page_images (page_id, uploader_id, name, storage_key, mime_type, size_bytes, width, height)
    SELECT p.id, p.author_id, 'plan.png', gen_random_uuid(), 'image/png', 10, 40, 20 FROM pages p WHERE p.id = ${wlan}`);
  const [image] = (await data(admin)).pages[1]!.images;
  assert.deepEqual([image!.width, image!.height], [40, 20]);

  // A page that is restricted later disappears, and so does a deleted one.
  await installation.sql(`INSERT INTO page_readers (page_id, group_id) SELECT ${wlan}, id FROM groups WHERE name = 'Küche'`);
  assert.deepEqual((await data(admin)).pages.map(({ title }) => title), ['Regeln']);
  await installation.sql(`DELETE FROM pages WHERE title = 'Regeln'`);
  assert.deepEqual((await data(admin)).pages, []);
});
