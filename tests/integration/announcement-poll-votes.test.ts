import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Votes are cast, changed and counted; the result stays hidden until the own vote or the end; nobody learns who voted.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Küche');
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Beispiel', '${hash}'), ('Ben', 'Ben', 'Beispiel', '${hash}'), ('Zoe', 'Zoe', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname IN ('Anna', 'Ben') AND g.name = 'Teilnehmer') OR (a.nickname = 'Zoe' AND g.name = 'Küche');
    INSERT INTO announcements (author_id, title, body) SELECT id, 'Abendessen', 'x' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO announcements (author_id, title, body) SELECT id, 'Ohne Umfrage', 'x' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO announcement_audience (announcement_id, group_id) SELECT a.id, g.id FROM announcements a, groups g WHERE a.title = 'Ohne Umfrage' AND g.name = 'Küche';
    INSERT INTO announcement_polls (announcement_id, question, multiple_choice) SELECT id, 'Was essen wir?', true FROM announcements WHERE title = 'Abendessen';
    INSERT INTO announcement_polls (announcement_id, question) SELECT id, 'Nur Küche?' FROM announcements WHERE title = 'Ohne Umfrage';
    INSERT INTO announcement_poll_options (announcement_id, position, label)
    SELECT n.id, o.position, o.label FROM announcements n, (VALUES (0, 'Pizza'), (1, 'Nudeln'), (2, 'Burger')) AS o(position, label) WHERE n.title IN ('Abendessen', 'Ohne Umfrage');
  `);
  const id = await installation.sql("SELECT id FROM announcements WHERE title = 'Abendessen'");
  const kitchenId = await installation.sql("SELECT id FROM announcements WHERE title = 'Ohne Umfrage'");
  const option = (position: number, announcement = id) =>
    installation.sql(`SELECT id FROM announcement_poll_options WHERE announcement_id = ${announcement} AND position = ${position}`);
  const [pizza, pasta, burger] = [await option(0), await option(1), await option(2)];
  const cookieFor = async (nickname: string) => (await login(nickname, nickname === 'Admin' ? 'Admin-Test-123' : 'Passwort-Test-1')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [anna, ben, zoe, admin] = [await cookieFor('Anna'), await cookieFor('Ben'), await cookieFor('Zoe'), await cookieFor('Admin')];
  const vote = (cookie: string | null, options: readonly string[], announcement = id) => {
    const body = new URLSearchParams(options.map((value) => ['option', value]));
    return request(`/announcements/${announcement}/poll/vote`, { method: 'POST', redirect: 'manual', headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, body });
  };
  const view = async (cookie: string, announcement = id) => {
    const response = await request(`/announcements/${announcement}/poll`, { headers: { Cookie: cookie } });
    return { status: response.status, poll: response.status === 200 ? (await response.json() as { poll: { options: { label: string; votes: number | null; own: boolean }[]; voters: number | null; ended: boolean } }).poll : null };
  };

  // Before the own vote there are no numbers at all, not even for administrators.
  for (const cookie of [anna, admin]) {
    const { poll } = await view(cookie);
    assert.deepEqual(poll!.options.map((row) => row.votes), [null, null, null]);
    assert.equal(poll!.voters, null);
  }
  // Rejected: not signed in, nothing or an unknown answer chosen, an answer of another poll, an unknown announcement.
  assert.equal((await vote(null, [pizza!])).status, 401);
  assert.equal((await vote(anna, [])).status, 422);
  assert.equal((await vote(anna, ['999999'])).status, 422);
  assert.equal((await vote(anna, [await option(0, kitchenId)])).status, 422);
  assert.equal((await vote(anna, [pizza!], '999999')).status, 404);
  assert.equal(await installation.sql('SELECT count(*) FROM announcement_poll_votes'), '0');

  // Several answers are one vote; the first votes show the result to those who voted.
  assert.equal((await vote(anna, [pizza!, pasta!])).status, 200);
  assert.equal((await vote(ben, [pizza!])).status, 200);
  const own = (await view(anna)).poll!;
  assert.deepEqual(own.options.map((row) => [row.votes, row.own]), [[2, true], [1, true], [0, false]]);
  assert.equal(own.voters, 2);
  assert.deepEqual((await view(ben)).poll!.options.map((row) => row.own), [true, false, false]);
  // The view of an administrator who did not vote still shows no counts; the response holds no account at all.
  const adminView = await request(`/announcements/${id}/poll`, { headers: { Cookie: admin } });
  assert.doesNotMatch(await adminView.text(), /Anna|Ben|account/i);

  // Voting again replaces the vote, it does not add to it.
  assert.equal((await vote(anna, [burger!])).status, 200);
  assert.equal(await installation.sql(`SELECT count(*) FROM announcement_poll_votes v JOIN accounts a ON a.id = v.account_id WHERE a.nickname = 'Anna'`), '1');
  assert.deepEqual((await view(ben)).poll!.options.map((row) => row.votes), [1, 0, 1]);

  // A single-choice poll takes exactly one answer.
  await installation.sql(`UPDATE announcement_polls SET multiple_choice = false WHERE announcement_id = ${id}`);
  assert.equal((await vote(ben, [pizza!, pasta!])).status, 422);
  assert.equal((await vote(ben, [pasta!])).status, 200);

  // Only whoever may see the announcement may see and vote in its poll.
  assert.equal((await view(anna, kitchenId)).status, 404);
  assert.equal((await vote(anna, [await option(0, kitchenId)], kitchenId)).status, 404);
  assert.equal((await vote(zoe, [await option(0, kitchenId)], kitchenId)).status, 200);

  // After the end nobody can vote, the result shows to everyone and the votes stay.
  await installation.sql(`UPDATE announcement_polls SET ends_at = CURRENT_TIMESTAMP - interval '1 minute' WHERE announcement_id = ${id}`);
  const ended = await vote(anna, [pizza!]);
  assert.equal(ended.status, 409);
  assert.equal((await view(zoe)).poll!.ended, true);
  assert.deepEqual((await view(zoe)).poll!.options.map((row) => row.votes), [0, 1, 1]);
  assert.equal(await installation.sql('SELECT count(*) FROM announcement_poll_votes'), '3');
  // A withdrawn announcement is closed for voting as well.
  await installation.sql(`UPDATE announcement_polls SET ends_at = NULL WHERE announcement_id = ${id}; UPDATE announcements SET withdrawn_at = CURRENT_TIMESTAMP WHERE id = ${id}`);
  assert.equal((await vote(anna, [pizza!])).status, 409);

  // Switched off, polls answer nothing; the home list stops mentioning them.
  await installation.sql("UPDATE installation SET disabled_features = ARRAY['polls']");
  assert.equal((await view(anna)).status, 403);
  assert.equal((await vote(anna, [pizza!])).status, 403);
});

test('The home list names a poll and the number of people who voted.', async (t) => {
  const { installation, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Anna', 'Anna', 'Beispiel', '${hash}'), ('Ben', 'Ben', 'Beispiel', '${hash}');
    INSERT INTO announcements (author_id, title, body) SELECT id, 'Abendessen', 'x' FROM accounts WHERE nickname = 'Admin';
    INSERT INTO announcement_polls (announcement_id, question, multiple_choice) SELECT id, 'Was essen wir?', true FROM announcements;
    INSERT INTO announcement_poll_options (announcement_id, position, label) SELECT id, o.p, 'A' || o.p FROM announcements, generate_series(0, 1) o(p);
    INSERT INTO announcement_poll_votes (announcement_id, option_id, account_id)
    SELECT o.announcement_id, o.id, a.id FROM announcement_poll_options o, accounts a WHERE a.nickname IN ('Anna', 'Ben');
  `);
  const cookie = (await login('Anna', 'Passwort-Test-1')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const list = await request('/announcements/list', { headers: { Cookie: cookie } });
  const { announcements } = await list.json() as { announcements: { title: string; pollVoters: number | null }[] };
  // Two people voted for two answers each: the count is of people.
  assert.deepEqual(announcements.map((item) => [item.title, item.pollVoters]), [['Abendessen', 2]]);
});
