import assert from 'node:assert/strict';
import { chmod, cp, mkdtemp, rm } from 'node:fs/promises';
import { test } from 'node:test';
import type { NotificationFeed } from '../../src/domain/notifications';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import type { TournamentData } from '../../src/domain/tournaments';
import { hashPassword } from '../../src/server/accounts/password';
import { isolatedInstallation, root } from '../fixtures/installation';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Ergebnis-1';
const inHours = (hours: number) => toBerlinLocalInput(new Date(Date.now() + hours * 3_600_000));

test('Ergebnisse melden, bestätigen und widersprechen, mit dem Eintrag in der Glocke des Empfängers.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  const nicknames = ['Otto', 'Anna', 'Bert', 'Cleo', 'Dora', 'Emil'];
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ${nicknames.map((name) => `('${name}', '${name}', 'Test', '${hash}')`).join(', ')};
    INSERT INTO groups (name) VALUES ('Leitung');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Otto' AND g.name = 'Leitung';
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'tournaments.manage' FROM groups WHERE name = 'Leitung';
  `);

  const signIn = async (nickname: string) => {
    const Cookie = (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
    const accountId = await sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
    const post = (path: string, fields: Record<string, string>) => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      return request(path, { method: 'POST', headers: { Cookie, Origin: origin }, body });
    };
    return {
      nickname,
      accountId,
      post,
      act: (id: string, intent: string, fields: Record<string, string> = {}) =>
        post(`/tournaments/${id}/actions`, { intent, ...fields }),
      read: async (id: string) =>
        (await (await request(`/tournaments/${id}/data`, { headers: { Cookie } })).json() as TournamentData).tournament,
      bell: async () => await (await request('/notifications', { headers: { Cookie } })).json() as NotificationFeed,
      markRead: (entries: unknown[]) => request('/notifications/read', {
        method: 'POST', headers: { Cookie, Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries }),
      }),
    };
  };
  type Person = Awaited<ReturnType<typeof signIn>>;
  const people: Person[] = [];
  for (const nickname of nicknames) people.push(await signIn(nickname));
  const [otto, anna, bert, cleo, dora, emil] = people as [Person, Person, Person, Person, Person, Person];

  const errorOf = async (response: Response) => [response.status, (await response.json() as { error: string }).error];
  const ok = async (response: Response) => assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  const results = async (person: Person) => {
    const { fresh, earlier } = await person.bell();
    const only = (list: NotificationFeed['fresh']) => list.flatMap((entry) => (entry.kind === 'result' ? [entry] : []));
    return { fresh: only(fresh), earlier: only(earlier) };
  };
  const counts = async (person: Person) => {
    const { fresh, earlier } = await results(person);
    return [fresh.length, earlier.length];
  };
  const fields = {
    title: 'Cup', format: 'knockout', maxParticipants: '4', startsAt: inHours(48), registrationClosesAt: inHours(24),
    location: '', gameMode: '', rules: '',
  };
  const create = async (change: Record<string, string> = {}) => {
    const response = await otto.post('/tournaments/items', { ...fields, ...change });
    assert.equal(response.status, 201);
    return (await response.json() as { id: string }).id;
  };
  const start = async (id: string) => {
    await ok(await otto.act(id, 'close'));
    await ok(await otto.act(id, 'draw'));
    await ok(await otto.act(id, 'start', { seeding: (await otto.read(id)).seeding!.join(',') }));
  };

  // A team tournament with one match: Anna and Cleo are the captains.
  const teams = await create({ title: 'Teams', entryKind: 'team', teamSize: '2', substitutes: '0', maxParticipants: '2' });
  for (const [captain, member, name] of [[anna, bert, 'Alpha'], [cleo, dora, 'Bravo']] as const) {
    await ok(await captain.act(teams, 'found-team', { name, open: 'true' }));
    const teamId = await sql(`SELECT id FROM tournament_teams WHERE name = '${name}'`);
    await ok(await member.act(teams, 'join-team', { teamId }));
  }
  await start(teams);
  const matchOf = async (id: string, index = 0) => (await otto.read(id)).matches[index]!;
  const match = await matchOf(teams);
  const score = { matchId: match.id, homeScore: '13', awayScore: '7' };

  // Strangers, plain team members and a leader who does not play report nothing.
  for (const person of [emil, bert, dora, otto]) {
    assert.equal((await person.act(teams, 'report', score)).status, 403, person.nickname);
  }
  assert.equal(await sql('SELECT count(*) FROM tournament_match_reports'), '0');

  // Both captains at once: exactly one report stands, the other side is asked to answer it.
  const both = await Promise.all([anna, cleo].map((captain) => captain.act(teams, 'report', score)));
  assert.deepEqual(both.map((response) => response.status).sort(), [200, 409]);
  assert.deepEqual(await errorOf(both.find((response) => response.status === 409)!),
    [409, 'Die Gegenseite hat inzwischen gemeldet. Bestätige oder widersprich.']);
  const [reporter, answerer] = both[0]!.status === 200 ? [anna, cleo] : [cleo, anna];
  const answererMember = answerer === anna ? bert : dora;
  assert.equal(await sql('SELECT count(*) FROM tournament_match_reports'), '1');

  // The entry shows in the bell of the one who has to answer, and nowhere else.
  assert.deepEqual(await counts(answerer), [1, 0]);
  for (const person of [reporter, answererMember, emil, otto]) assert.deepEqual(await counts(person), [0, 0], person.nickname);
  const entry = (await results(answerer)).fresh[0]!;
  assert.equal(entry.matchId, match.id);
  assert.deepEqual([entry.homeScore, entry.awayScore], [13, 7]);

  // Neither the reporting side nor a plain member answers.
  for (const person of [reporter, answererMember, emil, otto]) {
    assert.equal((await person.act(teams, 'confirm', { matchId: match.id, revision: '1' })).status, 403, person.nickname);
    assert.equal((await person.act(teams, 'dispute', { matchId: match.id, revision: '1' })).status, 403, person.nickname);
  }

  // Somebody else cannot mark it read; for the recipient it moves to "Früher" and stays open.
  const readRef = { kind: 'result', matchId: match.id, revision: 1 };
  await emil.markRead([readRef]);
  assert.deepEqual(await counts(answerer), [1, 0]);
  await ok(await answerer.markRead([readRef]));
  assert.deepEqual(await counts(answerer), [0, 1]);

  // Sending the same score again changes nothing: it stays read and the same revision.
  await ok(await reporter.act(teams, 'report', score));
  assert.deepEqual(await counts(answerer), [0, 1]);
  assert.equal((await matchOf(teams)).report?.revision, 1);

  // A changed report is new again, and confirming the old one changes nothing.
  await ok(await reporter.act(teams, 'report', { ...score, awayScore: '9' }));
  assert.deepEqual(await counts(answerer), [1, 0]);
  assert.deepEqual(await errorOf(await answerer.act(teams, 'confirm', { matchId: match.id, revision: '1' })),
    [409, 'Die Meldung wurde inzwischen geändert. Hier ist der neue Stand.']);
  assert.equal((await matchOf(teams)).homeScore, null);
  // Reading the old report does not mark the new one.
  await answerer.markRead([readRef]);
  assert.deepEqual(await counts(answerer), [1, 0]);

  // With a new captain the open report moves to their bell, unread.
  await ok(await answerer.markRead([{ ...readRef, revision: 2 }]));
  const answererTeam = await sql(`SELECT team_id FROM tournament_team_members WHERE account_id = ${answerer.accountId}`);
  await ok(await otto.act(teams, 'transfer-captain', { teamId: answererTeam, accountId: answererMember.accountId }));
  assert.deepEqual(await counts(answerer), [0, 0]);
  assert.deepEqual(await counts(answererMember), [1, 0]);

  // The confirmation makes it the result and takes the entry away; a leader's entry then comes too late.
  await ok(await answererMember.act(teams, 'confirm', { matchId: match.id, revision: '2' }));
  const decided = await matchOf(teams);
  assert.deepEqual([decided.homeScore, decided.awayScore, decided.decidedBy?.id], [13, 9, answererMember.accountId]);
  assert.equal(decided.report?.reporter.id, reporter.accountId);
  assert.deepEqual(await counts(answererMember), [0, 0]);
  assert.deepEqual(await errorOf(await otto.act(teams, 'result', { ...score, homeScore: '0' })),
    [409, 'Dieses Spiel hat schon ein Ergebnis.']);
  assert.equal((await reporter.act(teams, 'report', score)).status, 409);

  // A tournament of four single players: two semi-finals and the final.
  const solo = await create({ title: 'Einzel' });
  for (const player of [anna, bert, cleo, dora]) await ok(await player.act(solo, 'register'));
  await start(solo);
  const playersOf = async (index: number) => {
    const tournament = await otto.read(solo);
    const current = tournament.matches[index]!;
    const actor = (entryId: string | null) => people.find((person) =>
      person.accountId === tournament.competitors.find((competitor) => competitor.entryId === entryId)!.actorId)!;
    return { match: current, home: actor(current.homeEntryId), away: actor(current.awayEntryId) };
  };

  // A dispute: nobody confirms any more, the bell is empty and the leader decides.
  const first = await playersOf(0);
  const report = { matchId: first.match.id, homeScore: '2', awayScore: '1' };
  await ok(await first.home.act(solo, 'report', report));
  const answer = { matchId: first.match.id, revision: '1' };
  assert.equal((await first.away.act(solo, 'dispute', { ...answer, reason: 'x'.repeat(201) })).status, 422);
  await ok(await first.away.act(solo, 'dispute', { ...answer, reason: 'Es stand 1:2.' }));
  assert.equal((await playersOf(0)).match.report?.dispute?.reason, 'Es stand 1:2.');
  // The same score again does not end the dispute.
  assert.equal((await first.home.act(solo, 'report', report)).status, 409);
  assert.equal((await playersOf(0)).match.report?.dispute?.reason, 'Es stand 1:2.');
  assert.deepEqual(await counts(first.away), [0, 0]);
  assert.deepEqual(await errorOf(await first.away.act(solo, 'confirm', answer)),
    [409, 'Gegen diese Meldung gibt es schon einen Widerspruch.']);
  assert.equal((await first.away.act(solo, 'report', report)).status, 409);
  assert.equal((await emil.act(solo, 'result', report)).status, 403);
  // The leader's entry names the report they saw; without it, or with an outdated one, nothing changes.
  const ruling = { matchId: first.match.id, homeScore: '1', awayScore: '2' };
  for (const seen of [ruling, { ...ruling, revision: '2' }]) {
    assert.deepEqual(await errorOf(await otto.act(solo, 'result', seen)),
      [409, 'Die Meldung wurde inzwischen geändert. Hier ist der neue Stand.']);
  }
  assert.equal((await playersOf(0)).match.homeScore, null);
  await ok(await otto.act(solo, 'result', { ...ruling, revision: '1' }));
  const ruled = await playersOf(0);
  assert.equal(ruled.match.report, null);
  assert.equal(ruled.match.decidedBy?.id, otto.accountId);
  const final = async () => (await otto.read(solo)).matches.at(-1)!;
  assert.equal((await final()).homeEntryId, ruled.match.awayEntryId);

  // After a dispute the reporter changes the score; it waits for the other side again, and its confirmation counts.
  const second = await playersOf(1);
  const other = { matchId: second.match.id, homeScore: '0', awayScore: '2' };
  await ok(await second.away.act(solo, 'report', other));
  await ok(await second.home.act(solo, 'dispute', { matchId: second.match.id, revision: '1' }));
  await ok(await second.away.act(solo, 'report', { ...other, homeScore: '1' }));
  assert.deepEqual(await counts(second.home), [1, 0]);
  assert.equal((await playersOf(1)).match.report?.dispute, null);
  await ok(await second.home.act(solo, 'confirm', { matchId: second.match.id, revision: '2' }));
  assert.equal((await final()).awayEntryId, second.match.awayEntryId);

  // Cancelling lets an open report lapse.
  const last = await playersOf(2);
  await ok(await last.home.act(solo, 'report', { matchId: last.match.id, homeScore: '2', awayScore: '0' }));
  assert.deepEqual(await counts(last.away), [1, 0]);
  await ok(await otto.act(solo, 'cancel'));
  assert.deepEqual(await counts(last.away), [0, 0]);
  assert.equal((await last.away.act(solo, 'confirm', { matchId: last.match.id, revision: '1' })).status, 409);
});

test('Beim Update bleiben laufende Turniere und ihre Spiele bestehen.', async (t) => {
  const migrationsDirectory = await mkdtemp(`${root}.lantern-upgrade-migrations.`);
  await chmod(migrationsDirectory, 0o755);
  const installation = isolatedInstallation(t, { migrationsDirectory });
  t.after(() => rm(migrationsDirectory, { recursive: true, force: true }));
  const added = 'V030__tournament_match_reports.sql';
  // The state before the update: without this migration and the later ones, which Flyway would apply ahead of it.
  const isEarlier = (source: string) => Number(/\/V(\d+)__[^/]*$/.exec(source)?.[1] ?? 0) < 30;
  await cp(`${root}db/migrations`, migrationsDirectory, { recursive: true, filter: isEarlier });
  await installation.migrate();
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
      VALUES ('Kim', 'Kim', 'Beispiel', 'x'), ('Lee', 'Lee', 'Beispiel', 'x');
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, started_at, created_by)
      SELECT 'Kicker', 'knockout', 2, now(), now(), now(), min(id) FROM accounts;
    INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed)
      SELECT t.id, 'solo', a.id, row_number() OVER (ORDER BY a.id) FROM tournaments t, accounts a;
    INSERT INTO tournament_matches (tournament_id, round, position, home_entry_id, away_entry_id)
      SELECT tournament_id, 1, 0, min(id), max(id) FROM tournament_entries GROUP BY tournament_id;
  `);

  await cp(`${root}db/migrations/${added}`, `${migrationsDirectory}/${added}`);
  await installation.compose(['run', '--rm', 'flyway']);

  assert.equal(await installation.sql('SELECT count(*) FROM tournament_matches WHERE decided_at IS NULL'), '1');
  await installation.sql(`
    INSERT INTO tournament_match_reports (match_id, side, reported_by, home_score, away_score, reported_at)
      SELECT m.id, 'home', min(a.id), 2, 1, now() FROM tournament_matches m, accounts a GROUP BY m.id;
  `);
  assert.equal(await installation.sql('SELECT revision FROM tournament_match_reports'), '1');
});
