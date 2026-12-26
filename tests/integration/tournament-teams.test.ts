import assert from 'node:assert/strict';
import { chmod, cp, mkdtemp, rm } from 'node:fs/promises';
import { test } from 'node:test';
import type { NotificationFeed } from '../../src/domain/notifications';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import type { TournamentData } from '../../src/domain/tournaments';
import { hashPassword } from '../../src/server/accounts/password';
import { isolatedInstallation, root } from '../fixtures/installation';
import { currentVersion } from '../fixtures/tournament-version';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Teams-1';
const inHours = (hours: number) => toBerlinLocalInput(new Date(Date.now() + hours * 3_600_000));

test("Teams: captain's rights, last place, invitations in the bell and interventions of the tournament direction.", async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  const nicknames = ['Otto', 'Anna', 'Bert', 'Cleo', 'Dora', 'Emil', 'Fina'];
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
      act: async (id: string, intent: string, fields: Record<string, string> = {}) =>
        post(`/tournaments/${id}/actions`, { intent, ...await currentVersion(sql, id, intent), ...fields }),
      read: async (id: string) =>
        await (await request(`/tournaments/${id}/data`, { headers: { Cookie } })).json() as TournamentData,
      bell: async () => await (await request('/notifications', { headers: { Cookie } })).json() as NotificationFeed,
      markRead: (entries: unknown[]) => request('/notifications/read', {
        method: 'POST', headers: { Cookie, Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries }),
      }),
    };
  };
  const [otto, anna, bert, cleo, dora, emil, fina] = await Promise.all(nicknames.map(signIn)) as [
    Awaited<ReturnType<typeof signIn>>, Awaited<ReturnType<typeof signIn>>, Awaited<ReturnType<typeof signIn>>,
    Awaited<ReturnType<typeof signIn>>, Awaited<ReturnType<typeof signIn>>, Awaited<ReturnType<typeof signIn>>,
    Awaited<ReturnType<typeof signIn>>,
  ];

  const errorOf = async (response: Response) => [response.status, (await response.json() as { error: string }).error];
  const ok = async (response: Response) => assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  const fields = {
    title: 'CS2', format: 'knockout', maxParticipants: '2', startsAt: inHours(48), registrationClosesAt: inHours(24),
    location: '', gameMode: '', rules: '', entryKind: 'team', teamSize: '2', substitutes: '1',
  };
  const create = async (change: Record<string, string> = {}) => {
    const response = await otto.post('/tournaments/items', { ...fields, ...change });
    assert.equal(response.status, 201);
    return (await response.json() as { id: string }).id;
  };
  const id = await create();
  const teamOf = (name: string) => sql(`SELECT id FROM tournament_teams WHERE name = '${name}' AND tournament_id = ${id}`);
  const places = () => sql(`SELECT count(*) FROM tournament_entries WHERE tournament_id = ${id}`);

  // Nobody signs up on their own in a team tournament.
  assert.equal((await anna.act(id, 'register')).status, 409);
  await ok(await anna.act(id, 'found-team', { name: 'Alpha', open: 'false' }));
  assert.deepEqual(await errorOf(await bert.act(id, 'found-team', { name: 'alpha', open: 'true' })),
    [409, 'Diesen Teamnamen gibt es in diesem Turnier schon.']);
  assert.equal((await anna.act(id, 'found-team', { name: 'Zweites', open: 'true' })).status, 409);
  const alpha = await teamOf('Alpha');
  // One member of two: no place yet.
  assert.equal(await places(), '0');
  // Who takes part is fixed once there is a team.
  assert.equal((await otto.act(id, 'update', { ...fields, teamSize: '3' })).status, 409);
  await ok(await otto.act(id, 'update', { ...fields, title: 'CS2 5 gegen 5' }));

  // Without an invitation a closed team takes nobody; only the captain invites.
  assert.equal((await bert.act(id, 'join-team', { teamId: alpha })).status, 403);
  assert.equal((await bert.act(id, 'invite', { teamId: alpha, accountId: cleo.accountId })).status, 403);

  // The invitation shows in the bell of the invited person only.
  await ok(await anna.act(id, 'invite', { teamId: alpha, accountId: bert.accountId }));
  const invitationsOf = (list: NotificationFeed['fresh']) => list.filter((entry) => entry.kind === 'invitation');
  assert.equal(invitationsOf((await bert.bell()).fresh).length, 1);
  assert.equal(invitationsOf((await cleo.bell()).fresh).length, 0);
  assert.equal((await bert.read(id)).tournament.myInvitations.length, 1);
  // Others do not learn whom a team has invited.
  assert.deepEqual((await cleo.read(id)).tournament.teams[0]!.invited, []);
  // Somebody else cannot mark it read; the recipient can, and it moves to "Earlier".
  await cleo.markRead([{ kind: 'invitation', teamId: alpha }]);
  assert.equal(invitationsOf((await bert.bell()).fresh).length, 1);
  assert.equal((await bert.markRead([{ kind: 'invitation', teamId: alpha }])).status, 200);
  assert.equal(invitationsOf((await bert.bell()).fresh).length, 0);
  assert.equal(invitationsOf((await bert.bell()).earlier).length, 1);

  // Accepting after the invitation was withdrawn changes nothing.
  await ok(await anna.act(id, 'withdraw-invitation', { teamId: alpha, accountId: bert.accountId }));
  assert.deepEqual(await errorOf(await bert.act(id, 'accept', { teamId: alpha })), [409, 'Die Einladung gilt nicht mehr.']);
  assert.equal(invitationsOf((await bert.bell()).earlier).length, 0);

  // Accepting completes the team, which takes its place, and the entry in the bell is gone.
  await ok(await anna.act(id, 'invite', { teamId: alpha, accountId: bert.accountId }));
  await ok(await bert.act(id, 'accept', { teamId: alpha }));
  assert.equal(await places(), '1');
  assert.equal(invitationsOf((await bert.bell()).fresh).length, 0);
  assert.equal((await bert.read(id)).tournament.joined, true);

  // A member is not the captain.
  assert.equal((await bert.act(id, 'remove-member', { teamId: alpha, accountId: anna.accountId })).status, 403);
  assert.equal((await bert.act(id, 'dissolve-team', { teamId: alpha })).status, 403);
  assert.equal((await bert.act(id, 'transfer-captain', { teamId: alpha, accountId: bert.accountId })).status, 403);
  assert.deepEqual(await errorOf(await anna.act(id, 'leave-team', { teamId: alpha })),
    [409, 'Der Kapitän gibt die Rolle zuerst ab.']);

  // Two at once for the last seat in the team: exactly one gets it.
  await ok(await anna.act(id, 'team-open', { teamId: alpha, open: 'true' }));
  const seats = await Promise.all([cleo, dora].map((person) => person.act(id, 'join-team', { teamId: alpha })));
  assert.deepEqual(seats.map((response) => response.status).sort(), [200, 409]);
  const substitute = seats[0]!.status === 200 ? cleo : dora;
  const outsider = substitute === cleo ? dora : cleo;
  assert.deepEqual(await errorOf(await outsider.act(id, 'join-team', { teamId: alpha })), [409, 'Das Team ist voll.']);

  // Two teams one player short and one place left: exactly one of the joins gets it.
  await ok(await outsider.act(id, 'found-team', { name: 'Bravo', open: 'true' }));
  await ok(await emil.act(id, 'found-team', { name: 'Charlie', open: 'true' }));
  await ok(await anna.act(id, 'remove-member', { teamId: alpha, accountId: substitute.accountId }));
  const [bravo, charlie] = [await teamOf('Bravo'), await teamOf('Charlie')];
  const last = await Promise.all([
    substitute.act(id, 'join-team', { teamId: bravo }),
    fina.act(id, 'join-team', { teamId: charlie }),
  ]);
  assert.deepEqual(last.map((response) => response.status).sort(), [200, 409]);
  assert.equal(await places(), '2');
  assert.deepEqual(await errorOf(last.find((response) => response.status === 409)!), [409, 'Das Turnier ist voll.']);
  // A team that already holds its place still takes a substitute.
  const loser = last[0]!.status === 200 ? fina : substitute;
  await ok(await loser.act(id, 'join-team', { teamId: alpha }));

  // An invitation does not reserve a seat: the full team refuses it.
  await ok(await anna.act(id, 'remove-member', { teamId: alpha, accountId: loser.accountId }));
  await ok(await anna.act(id, 'invite', { teamId: alpha, accountId: loser.accountId }));
  await sql(`INSERT INTO tournament_team_members (team_id, tournament_id, account_id) VALUES (${alpha}, ${id}, ${otto.accountId})`);
  assert.deepEqual(await errorOf(await loser.act(id, 'accept', { teamId: alpha })), [409, 'Das Team ist voll.']);
  await sql(`DELETE FROM tournament_team_members WHERE account_id = ${otto.accountId}`);

  // After the deadline the invitation is void, the captain has no say, and the leader still does.
  await ok(await otto.act(id, 'close'));
  assert.deepEqual(await errorOf(await loser.act(id, 'accept', { teamId: alpha })), [409, 'Die Anmeldung ist geschlossen.']);
  assert.equal(invitationsOf((await loser.bell()).fresh).length, 0);
  assert.equal((await anna.act(id, 'remove-member', { teamId: alpha, accountId: bert.accountId })).status, 409);
  assert.equal((await bert.act(id, 'leave-team', { teamId: alpha })).status, 409);
  assert.equal((await bert.act(id, 'admit-member', { teamId: alpha, accountId: loser.accountId })).status, 403);
  await ok(await otto.act(id, 'admit-member', { teamId: alpha, accountId: loser.accountId }));
  await ok(await otto.act(id, 'transfer-captain', { teamId: alpha, accountId: bert.accountId }));
  await ok(await otto.act(id, 'remove-member', { teamId: alpha, accountId: anna.accountId }));
  await ok(await otto.act(id, 'remove-member', { teamId: alpha, accountId: loser.accountId }));
  // Below its size the team loses its place.
  assert.equal(await places(), '1');
  await ok(await otto.act(id, 'dissolve-team', { teamId: alpha }));
  assert.equal(await sql(`SELECT count(*) FROM tournament_team_members WHERE team_id = ${alpha}`), '0');

  // Founding or joining removes the other invitations of the tournament.
  const second = await create({ title: 'Zweites' });
  await ok(await anna.act(second, 'found-team', { name: 'Delta', open: 'false' }));
  const delta = await sql(`SELECT id FROM tournament_teams WHERE name = 'Delta'`);
  await ok(await anna.act(second, 'invite', { teamId: delta, accountId: bert.accountId }));
  await ok(await bert.act(second, 'found-team', { name: 'Echo', open: 'false' }));
  assert.equal(invitationsOf((await bert.bell()).fresh).length, 0);

  // Only the captain opens the team.
  assert.equal((await bert.act(second, 'team-open', { teamId: delta, open: 'true' })).status, 403);

  // Declining, dissolving, cancelling and deleting each take the invitation out of the bell.
  const invitedCount = async () => {
    const { fresh, earlier } = await cleo.bell();
    return invitationsOf(fresh).length + invitationsOf(earlier).length;
  };
  const inviteCleo = async (tournamentId: string, teamId: string) => {
    await ok(await anna.act(tournamentId, 'invite', { teamId, accountId: cleo.accountId }));
    assert.equal(await invitedCount(), 1);
  };
  const foundByAnna = async (tournamentId: string, name: string) => {
    await ok(await anna.act(tournamentId, 'found-team', { name, open: 'false' }));
    return sql(`SELECT id FROM tournament_teams WHERE name = '${name}'`);
  };
  await inviteCleo(second, delta);
  await ok(await cleo.act(second, 'decline', { teamId: delta }));
  assert.equal(await invitedCount(), 0);
  await inviteCleo(second, delta);
  await ok(await anna.act(second, 'dissolve-team', { teamId: delta }));
  assert.equal(await invitedCount(), 0);
  await inviteCleo(second, await foundByAnna(second, 'Foxtrot'));
  await ok(await otto.act(second, 'cancel'));
  assert.equal(await invitedCount(), 0);
  const third = await create({ title: 'Drittes' });
  await inviteCleo(third, await foundByAnna(third, 'Golf'));
  await ok(await otto.act(third, 'delete'));
  assert.equal(await invitedCount(), 0);

  // The bell is told when an invitation will expire, and a passed deadline hides it everywhere.
  const fourth = await create({ title: 'Viertes' });
  await inviteCleo(fourth, await foundByAnna(fourth, 'Hotel'));
  const { expiresInMs } = await cleo.bell();
  assert.ok(expiresInMs! > 23 * 3_600_000 && expiresInMs! <= 24 * 3_600_000, `${expiresInMs}`);
  await sql(`UPDATE tournaments SET registration_closes_at = now() - interval '1 second' WHERE id = ${fourth}`);
  assert.equal(await invitedCount(), 0);
  assert.equal((await cleo.bell()).expiresInMs, null);
  assert.deepEqual((await cleo.read(fourth)).tournament.myInvitations, []);
  assert.deepEqual((await anna.read(fourth)).tournament.teams[0]!.invited, []);

  // A running leaderboard still invites, and the invitation does not expire with time. A passed time here would make
  // the bell load again without end.
  const ranking = await create({ title: 'Rangliste', format: 'leaderboard', scoring: 'points' });
  await sql(`UPDATE tournaments SET starts_at = now() - interval '1 hour', registration_closes_at = now() - interval '1 hour'
    WHERE id = ${ranking}`);
  await inviteCleo(ranking, await foundByAnna(ranking, 'India'));
  assert.equal((await cleo.bell()).expiresInMs, null);
});

test('On update, single-player tournaments and their sign-ups stay.', async (t) => {
  const migrationsDirectory = await mkdtemp(`${root}.leetnet-upgrade-migrations.`);
  await chmod(migrationsDirectory, 0o755);
  const installation = isolatedInstallation(t, { migrationsDirectory });
  t.after(() => rm(migrationsDirectory, { recursive: true, force: true }));
  const added = 'V028__tournament_teams.sql';
  // The state before the update: without this migration and the later ones, which Flyway would apply ahead of it.
  const isEarlier = (source: string) => Number(/\/V(\d+)__[^/]*$/.exec(source)?.[1] ?? 0) < 28;
  await cp(`${root}db/migrations`, migrationsDirectory, { recursive: true, filter: isEarlier });
  await installation.migrate();
  await installation.sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Kim', 'Kim', 'Beispiel', 'x');
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, created_by)
      SELECT 'Kicker', 'knockout', 4, now() + interval '1 day', now() + interval '1 day', id FROM accounts;
    INSERT INTO tournament_entries (tournament_id, entry_kind, account_id)
      SELECT t.id, 'solo', a.id FROM tournaments t, accounts a;
  `);

  await cp(`${root}db/migrations/${added}`, `${migrationsDirectory}/${added}`);
  await installation.compose(['run', '--rm', 'flyway']);

  assert.equal(
    await installation.sql(`SELECT title || '/' || entry_kind || '/' || coalesce(team_size::text, 'none') FROM tournaments`),
    'Kicker/solo/none',
  );
  assert.equal(await installation.sql('SELECT count(*) FROM tournament_entries WHERE account_id IS NOT NULL'), '1');
});
