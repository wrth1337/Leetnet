import assert from 'node:assert/strict';
import { chmod, cp, mkdtemp, rm } from 'node:fs/promises';
import { test } from 'node:test';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import type { TournamentData, TournamentDetail } from '../../src/domain/tournaments';
import { hashPassword } from '../../src/server/accounts/password';
import { isolatedInstallation, root } from '../fixtures/installation';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Korrektur-1';
const inHours = (hours: number) => toBerlinLocalInput(new Date(Date.now() + hours * 3_600_000));

test('Die Turnierleitung korrigiert Ergebnisse, lässt ausscheiden und nimmt das zurück.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  const nicknames = ['Otto', 'Anna', 'Bert', 'Cleo', 'Dora'];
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
      accountId,
      post,
      act: (id: string, intent: string, fields: Record<string, string> = {}) =>
        post(`/tournaments/${id}/actions`, { intent, ...fields }),
      read: async (id: string) =>
        (await (await request(`/tournaments/${id}/data`, { headers: { Cookie } })).json() as TournamentData).tournament,
    };
  };
  type Person = Awaited<ReturnType<typeof signIn>>;
  const people: Person[] = [];
  for (const nickname of nicknames) people.push(await signIn(nickname));
  const [otto, anna, ...others] = people as [Person, Person, ...Person[]];
  const players = [anna, ...others];
  const ok = async (response: Response) => assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  const reasonOf = async (response: Response) =>
    [response.status, (await response.json() as { error: string }).error];

  const fields = {
    title: 'Cup', format: 'knockout', maxParticipants: '4', startsAt: inHours(48), registrationClosesAt: inHours(24),
    location: '', gameMode: '', rules: '', thirdPlace: 'on',
  };
  const { id } = await (await otto.post('/tournaments/items', fields)).json() as { id: string };
  for (const player of players) await ok(await otto.act(id, 'admit', { accountId: player.accountId }));
  await ok(await otto.act(id, 'close'));
  await ok(await otto.act(id, 'draw'));
  await ok(await otto.act(id, 'start', { seeding: (await otto.read(id)).seeding!.join(',') }));

  const read = () => otto.read(id);
  const semi = (tournament: TournamentDetail, position: number) =>
    tournament.matches.find((match) => match.round === 1 && match.position === position)!;
  const final = (tournament: TournamentDetail) => tournament.matches.find((match) => match.round === 2 && !match.thirdPlace)!;
  const third = (tournament: TournamentDetail) => tournament.matches.find((match) => match.thirdPlace)!;
  const score = (matchId: string, home: number, away: number) =>
    ({ matchId, homeScore: String(home), awayScore: String(away) });
  const start = await read();
  const [first, second] = [semi(start, 0), semi(start, 1)];
  await ok(await otto.act(id, 'result', score(first.id, 2, 0)));
  await ok(await otto.act(id, 'result', score(second.id, 2, 0)));
  await ok(await otto.act(id, 'result', score(third(start).id, 2, 1)));

  // Only leaders correct, let drop out and take that back.
  for (const intent of ['correct', 'drop-out', 'reinstate']) {
    const response = await anna.act(id, intent, { ...score(first.id, 0, 2), entryId: first.homeEntryId!, dependents: '' });
    assert.equal(response.status, 403, intent);
  }

  // The leader is shown the match for third place. Then somebody reports the final.
  const shown = third(start).id;
  const open = await read();
  const finalist = open.competitors.find((entry) => entry.entryId === final(open).homeEntryId)!;
  const reporter = players.find((player) => player.accountId === finalist.actorId)!;
  await ok(await reporter.act(id, 'report', score(final(open).id, 1, 0)));
  const before = await read();
  assert.deepEqual(await reasonOf(await otto.act(id, 'correct', { ...score(first.id, 0, 2), dependents: shown })),
    [409, 'Inzwischen sind weitere Spiele betroffen. Prüfe die neue Liste.']);
  assert.deepEqual((await read()).matches, before.matches, 'nothing changed');

  await ok(await otto.act(id, 'correct', { ...score(first.id, 0, 2), dependents: `${shown},${final(open).id}` }));
  const corrected = await read();
  assert.equal(semi(corrected, 0).awayScore, 2);
  assert.equal(final(corrected).homeEntryId, first.awayEntryId, 'the right one moved on');
  assert.equal(third(corrected).homeEntryId, first.homeEntryId);
  assert.equal(final(corrected).report, null);
  assert.equal(third(corrected).homeScore, null);
  assert.equal(await sql('SELECT count(*) FROM tournament_match_reports'), '0');

  // With the same winner only the score changes.
  await ok(await otto.act(id, 'result', score(final(corrected).id, 3, 1)));
  await ok(await otto.act(id, 'correct', { ...score(first.id, 1, 2), dependents: '' }));
  assert.equal(final(await read()).homeScore, 3);
  assert.equal((await otto.act(id, 'correct', { ...score(first.id, 2, 2), dependents: '' })).status, 422);

  // A drop-out gives the opponent of the open match a walkover, and the tournament is over.
  const loser = third(corrected).homeEntryId!;
  await ok(await otto.act(id, 'drop-out', { entryId: loser }));
  const dropped = await read();
  assert.equal(third(dropped).walkover, 'away');
  assert.equal(dropped.competitors.find((entry) => entry.entryId === loser)!.withdrawn, true);
  assert.equal(semi(dropped, 0).awayScore, 2, 'what was played stays');
  assert.equal((await otto.act(id, 'correct', { ...score(third(dropped).id, 2, 0), dependents: '' })).status, 409);

  // Taking it back works like a correction: the walkover has to be named.
  assert.equal((await otto.act(id, 'reinstate', { entryId: loser, dependents: '' })).status, 409);
  await ok(await otto.act(id, 'reinstate', { entryId: loser, dependents: third(dropped).id }));
  const back = await read();
  assert.equal(third(back).walkover, null);
  assert.equal(third(back).decidedAt, null);
  assert.equal(back.competitors.find((entry) => entry.entryId === loser)!.withdrawn, false);
  assert.equal((await otto.act(id, 'reinstate', { entryId: loser, dependents: '' })).status, 409);
});

test('Beim Update bleiben gespielte Ergebnisse bestehen und kampflose werden möglich.', async (t) => {
  const migrationsDirectory = await mkdtemp(`${root}.leetnet-upgrade-migrations.`);
  await chmod(migrationsDirectory, 0o755);
  const installation = isolatedInstallation(t, { migrationsDirectory });
  t.after(() => rm(migrationsDirectory, { recursive: true, force: true }));
  const added = 'V031__tournament_corrections.sql';
  // The state before the update: without this migration and the later ones, which Flyway would apply ahead of it.
  const isEarlier = (source: string) => Number(/\/V(\d+)__[^/]*$/.exec(source)?.[1] ?? 0) < 31;
  await cp(`${root}db/migrations`, migrationsDirectory, { recursive: true, filter: isEarlier });
  await installation.migrate();
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
      VALUES ('Kim', 'Kim', 'Beispiel', 'x'), ('Lee', 'Lee', 'Beispiel', 'x');
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, started_at, created_by)
      SELECT 'Kicker', 'knockout', 2, now(), now(), now(), min(id) FROM accounts;
    INSERT INTO tournament_entries (tournament_id, entry_kind, account_id, seed)
      SELECT t.id, 'solo', a.id, row_number() OVER (ORDER BY a.id) FROM tournaments t, accounts a;
    INSERT INTO tournament_matches
      (tournament_id, round, position, home_entry_id, away_entry_id, home_score, away_score, decided_by, decided_at)
      SELECT tournament_id, 1, 0, min(id), max(id), 2, 1, (SELECT min(id) FROM accounts), now()
      FROM tournament_entries GROUP BY tournament_id;
  `);

  await cp(`${root}db/migrations/${added}`, `${migrationsDirectory}/${added}`);
  await installation.compose(['run', '--rm', 'flyway']);

  assert.equal(await installation.sql('SELECT home_score FROM tournament_matches WHERE walkover IS NULL'), '2');
  assert.equal(await installation.sql('SELECT count(*) FROM tournament_entries WHERE withdrawn_at IS NULL'), '2');
  // A result is a score or a walkover, never both.
  await assert.rejects(installation.sql("UPDATE tournament_matches SET walkover = 'home'"));
  await installation.sql("UPDATE tournament_matches SET walkover = 'home', home_score = NULL, away_score = NULL");
});
