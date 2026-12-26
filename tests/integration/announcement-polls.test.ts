import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { databaseClient, startInstalledWebApp } from '../fixtures/web-app';

test('A poll is saved with its announcement, fixed by the first vote, and closed on request.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Küche');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'announcements.publish' FROM groups WHERE name = 'Küche';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Koch', 'Kai', 'Beispiel', '${hash}'), ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname = 'Koch' AND g.name = 'Küche') OR (a.nickname = 'Gast' AND g.name = 'Teilnehmer');
  `);
  const cookieFor = async (nickname: string) => (await login(nickname, 'Passwort-Test-1')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [koch, gast] = [await cookieFor('Koch'), await cookieFor('Gast')];
  const post = (path: string, cookie: string | null, body: FormData | URLSearchParams = new URLSearchParams()) =>
    request(path, { method: 'POST', redirect: 'manual', headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: origin }, body });
  const form = (fields: Record<string, string | readonly string[]>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) for (const item of [value].flat()) data.append(key, item);
    return data;
  };
  const base = { title: 'Abendessen', body: 'Wir bestellen.' };
  const poll = { poll: 'save', pollQuestion: 'Was essen wir?', pollOptions: ['Pizza', 'Nudeln', ''], pollMultiple: 'on', pollEndsAt: '' };
  const count = (table: string) => installation.sql(`SELECT count(*) FROM ${table}`);

  // Invalid polls save nothing, not even the announcement.
  for (const [change, status] of [
    [{ pollOptions: ['Pizza'] }, 422], [{ pollOptions: ['Pizza', 'pizza'] }, 422], [{ pollQuestion: ' ' }, 422],
    [{ pollOptions: Array.from({ length: 9 }, (_, index) => `A${index}`) }, 422], [{ pollEndsAt: '2020-01-01T10:00' }, 422],
  ] as const) {
    assert.equal((await post('/announcements/create', koch, form({ ...base, ...poll, ...change }))).status, status);
  }
  assert.equal(await count('announcements'), '0');
  assert.equal((await post('/announcements/create', gast, form({ ...base, ...poll }))).status, 403);

  const created = await post('/announcements/create', koch, form({ ...base, ...poll }));
  assert.equal(created.status, 200);
  const { id } = await created.json() as { id: string };
  assert.equal(await installation.sql(`SELECT question || multiple_choice FROM announcement_polls WHERE announcement_id = ${id}`), 'Was essen wir?true');
  assert.equal(await installation.sql(`SELECT string_agg(label, ',' ORDER BY position) FROM announcement_poll_options WHERE announcement_id = ${id}`), 'Pizza,Nudeln');

  const loaded = async () => ({ version: await installation.sql(`SELECT version FROM announcements WHERE id = ${id}`) });
  // Without a poll field the poll stays; before the first vote everything can be replaced.
  assert.equal((await post(`/announcements/${id}/update`, koch, form({ ...await loaded(), title: 'Abendessen 2', body: 'x' }))).status, 200);
  assert.equal(await count('announcement_polls'), '1');
  const replaced = { ...poll, pollQuestion: 'Und jetzt?', pollOptions: ['Burger', 'Salat', 'Suppe'], pollMultiple: 'off', pollEndsAt: '2099-01-01T20:00' };
  assert.equal((await post(`/announcements/${id}/update`, koch, form({ ...await loaded(), ...base, ...replaced }))).status, 200);
  assert.equal(await installation.sql(`SELECT string_agg(label, ',' ORDER BY position) FROM announcement_poll_options WHERE announcement_id = ${id}`), 'Burger,Salat,Suppe');
  assert.equal(await installation.sql(`SELECT multiple_choice FROM announcement_polls WHERE announcement_id = ${id}`), 'f');
  assert.equal((await post(`/announcements/${id}/update`, gast, form({ ...base, ...replaced }))).status, 403);

  // The first vote fixes question and answers: changes and removal are refused and roll the announcement back.
  await installation.sql(`
    INSERT INTO announcement_poll_votes (announcement_id, option_id, account_id)
    SELECT ${id}, o.id, a.id FROM announcement_poll_options o, accounts a WHERE o.announcement_id = ${id} AND o.position = 0 AND a.nickname = 'Gast'`);
  const refused = await post(`/announcements/${id}/update`, koch, form({ ...await loaded(), title: 'Anders', body: 'y', ...replaced, pollQuestion: 'Geändert?' }));
  assert.equal(refused.status, 409);
  assert.equal((await post(`/announcements/${id}/update`, koch, form({ ...await loaded(), title: 'Anders', body: 'y', poll: 'remove' }))).status, 409);
  assert.equal(await installation.sql(`SELECT title FROM announcements WHERE id = ${id}`), 'Abendessen');
  assert.equal(await count('announcement_polls'), '1');
  // The end may still move, and an unchanged poll saves.
  const later = { ...replaced, pollEndsAt: '2099-02-02T21:15' };
  assert.equal((await post(`/announcements/${id}/update`, koch, form({ ...await loaded(), ...base, ...later }))).status, 200);
  assert.equal(await installation.sql(`SELECT to_char(ends_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD"T"HH24:MI') FROM announcement_polls WHERE announcement_id = ${id}`), '2099-02-02T21:15');
  assert.equal(await count('announcement_poll_votes'), '1');

  // Closing needs the announcement right and ends the poll now; repeating it is harmless and keeps the votes.
  assert.equal((await post(`/announcements/${id}/poll/close`, gast)).status, 403);
  assert.equal((await post(`/announcements/${id}/poll/close`, null)).status, 401);
  assert.equal((await post('/announcements/99999/poll/close', koch)).status, 404);
  // Ending the poll is a new version of the announcement: an editor still open on the old one cannot undo it unnoticed.
  const before = Number((await loaded()).version);
  const closing = await post(`/announcements/${id}/poll/close`, koch);
  assert.equal(closing.status, 200);
  assert.equal((await closing.json() as { version?: number }).version, before + 1);
  const outdated = await post(`/announcements/${id}/update`, koch, form({ ...base, ...later, version: String(before) }));
  assert.equal(outdated.status, 409);
  const { reason, current } = await outdated.json() as { reason: string; current: { poll: { ended: boolean } } };
  assert.deepEqual([reason, current.poll.ended], ['version-conflict', true]);
  assert.equal(await installation.sql(`SELECT ends_at <= CURRENT_TIMESTAMP FROM announcement_polls WHERE announcement_id = ${id}`), 't');
  const closedAt = await installation.sql(`SELECT ends_at FROM announcement_polls WHERE announcement_id = ${id}`);
  assert.equal((await post(`/announcements/${id}/poll/close`, koch)).status, 200);
  assert.equal(await installation.sql(`SELECT ends_at FROM announcement_polls WHERE announcement_id = ${id}`), closedAt);
  // The editor shows the closing time to the minute; sending that back is no new end in the past, a really changed one is.
  const shown = await installation.sql(`SELECT to_char(ends_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD"T"HH24:MI') FROM announcement_polls WHERE announcement_id = ${id}`);
  assert.equal((await post(`/announcements/${id}/update`, koch, form({ ...await loaded(), title: 'Abendessen', body: 'z', ...replaced, pollEndsAt: shown }))).status, 200);
  assert.equal((await post(`/announcements/${id}/update`, koch, form({ ...await loaded(), title: 'Abendessen', body: 'z', ...replaced, pollEndsAt: '2020-01-01T10:00' }))).status, 422);

  // Poll and votes go with the announcement; a vote does not keep its account from being deleted.
  await installation.sql("DELETE FROM group_memberships WHERE account_id IN (SELECT id FROM accounts WHERE nickname = 'Gast'); DELETE FROM accounts WHERE nickname = 'Gast'");
  assert.equal(await count('announcement_poll_votes'), '0');
  await installation.sql(`DELETE FROM announcements WHERE id = ${id}`);
  assert.deepEqual([await count('announcement_polls'), await count('announcement_poll_options')], ['0', '0']);
});

test('Switching polls off leaves existing polls alone and ignores poll fields.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const cookie = (await login('admin', 'Admin-Test-123')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const post = (path: string, body: FormData) =>
    request(path, { method: 'POST', redirect: 'manual', headers: { Cookie: cookie, Origin: origin }, body });
  const form = (fields: Record<string, string | readonly string[]>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) for (const item of [value].flat()) data.append(key, item);
    return data;
  };
  const fields = { title: 'Mit Umfrage', body: 'x', poll: 'save', pollQuestion: 'Q?', pollOptions: ['a', 'b'], pollMultiple: 'off', pollEndsAt: '' };
  const { id } = await (await post('/announcements/create', form(fields))).json() as { id: string };
  await installation.sql("UPDATE installation SET disabled_features = ARRAY['polls']");
  assert.equal((await post(`/announcements/${id}/update`, form({ ...fields, pollQuestion: 'Anders?', version: '1' }))).status, 200);
  assert.equal(await installation.sql(`SELECT question FROM announcement_polls WHERE announcement_id = ${id}`), 'Q?');
  const other = await post('/announcements/create', form(fields));
  assert.equal(other.status, 200);
  assert.equal(await installation.sql('SELECT count(*) FROM announcement_polls'), '1');
  assert.equal((await post(`/announcements/${id}/poll/close`, form({}))).status, 403);
  const editor = await request(`/announcements/${id}/edit`, { headers: { Cookie: cookie } });
  assert.doesNotMatch(await editor.text(), /Umfrage hinzufügen|Add poll|Was essen/);
});

test('A vote that is being written while the editor saves is kept, and the editor is refused.', async (t) => {
  const { installation, request, login, origin, database } = await startInstalledWebApp(t, 'Admin-Test-123');
  const cookie = (await login('admin', 'Admin-Test-123')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const post = (path: string, fields: Record<string, string | string[]>) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) for (const item of [value].flat()) body.append(key, item);
    return request(path, { method: 'POST', redirect: 'manual', headers: { Cookie: cookie, Origin: origin }, body });
  };
  const poll = { poll: 'save', pollQuestion: 'Q?', pollOptions: ['a', 'b'], pollMultiple: 'off', pollEndsAt: '' };
  const { id } = await (await post('/announcements/create', { title: 'T', body: 'x', ...poll })).json() as { id: string };

  // Voting takes the share lock first and writes after it; the editor has to wait for it and then see the vote.
  const voter = await databaseClient(t, database);
  await voter.query('BEGIN');
  await voter.query('SELECT 1 FROM announcement_polls WHERE announcement_id = $1 FOR SHARE', [id]);
  const saving = post(`/announcements/${id}/update`, { version: '1', title: 'T', body: 'y', ...poll, pollOptions: ['c', 'd'] });
  await new Promise((resolve) => setTimeout(resolve, 500));
  await voter.query(
    `INSERT INTO announcement_poll_votes (announcement_id, option_id, account_id)
     SELECT announcement_id, id, 1 FROM announcement_poll_options WHERE announcement_id = $1 AND position = 0`, [id],
  );
  await voter.query('COMMIT');
  assert.equal((await saving).status, 409);
  assert.equal(await installation.sql('SELECT count(*) FROM announcement_poll_votes'), '1');
  assert.equal(await installation.sql(`SELECT string_agg(label, ',' ORDER BY position) FROM announcement_poll_options WHERE announcement_id = ${id}`), 'a,b');
});
