import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import { groupTables } from '../../src/domain/tournament-groups';
import { notificationAddress, type NotificationFeed } from '../../src/domain/notifications';
import type { TournamentData, TournamentDetail, TournamentMatch } from '../../src/domain/tournaments';
import { hashPassword } from '../../src/server/accounts/password';
import { currentVersion } from '../fixtures/tournament-version';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Gruppen-1';
const inHours = (hours: number) => toBerlinLocalInput(new Date(Date.now() + hours * 3_600_000));

test('Round robin and a group stage are played through into the knockout bracket.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  const nicknames = ['Otto', 'Anna', 'Bert', 'Cleo', 'Dora', 'Emil', 'Finn'];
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
      bell: async () => await (await request('/notifications', { headers: { Cookie } })).json() as NotificationFeed,
      act: async (id: string, intent: string, fields: Record<string, string> = {}) =>
        post(`/tournaments/${id}/actions`, { intent, ...await currentVersion(sql, id, intent), ...fields }),
      read: async (id: string) =>
        (await (await request(`/tournaments/${id}/data`, { headers: { Cookie } })).json() as TournamentData).tournament,
    };
  };
  type Person = Awaited<ReturnType<typeof signIn>>;
  const people: Person[] = [];
  for (const nickname of nicknames) people.push(await signIn(nickname));
  const [otto, ...players] = people as [Person, ...Person[]];
  const [anna] = players as [Person];
  const ok = async (response: Response) => assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  const reasonOf = async (response: Response) =>
    [response.status, (await response.json() as { error: string }).error];

  const fields = {
    title: 'Liga', format: 'round_robin', maxParticipants: '4', startsAt: inHours(48), registrationClosesAt: inHours(24),
    location: '', gameMode: '', rules: '',
  };
  const create = async (change: Record<string, string>, count: number) => {
    const response = await otto.post('/tournaments/items', { ...fields, ...change });
    assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));
    const { id } = await response.json() as { id: string };
    for (const player of players.slice(0, count)) await ok(await otto.act(id, 'admit', { accountId: player.accountId }));
    await ok(await otto.act(id, 'close'));
    return id;
  };
  const start = async (id: string) => {
    await ok(await otto.act(id, 'draw'));
    await ok(await otto.act(id, 'start', { seeding: (await otto.read(id)).seeding!.join(',') }));
  };
  const score = (matchId: string, home: number, away: number) =>
    ({ matchId, homeScore: String(home), awayScore: String(away) });
  const personOf = (tournament: TournamentDetail, entryId: string) => {
    const { actorId } = tournament.competitors.find((entry) => entry.entryId === entryId)!;
    return players.find((player) => player.accountId === actorId)!;
  };

  // Round robin: too few, then three matchdays, a reported draw, and finished with the last result.
  const small = await create({ title: 'Zu klein' }, 2);
  assert.deepEqual(await reasonOf(await otto.act(small, 'draw')), [409, 'Jeder gegen jeden braucht mindestens 3 Teilnehmer.']);
  const league = await create({}, 4);
  await start(league);
  let tournament = await otto.read(league);
  assert.equal(tournament.matches.length, 6);
  assert.deepEqual([...new Set(tournament.matches.map((match) => match.round))].sort(), [1, 2, 3]);
  assert.ok(tournament.matches.every((match) => match.group === 1));
  await ok(await otto.act(league, 'round-times', { matchday_2: inHours(50), matchday_3: inHours(52) }));
  assert.deepEqual(Object.keys((await otto.read(league)).roundTimes).sort(), ['matchday_2', 'matchday_3']);

  const [drawn, ...rest] = tournament.matches as [TournamentMatch, ...TournamentMatch[]];
  await ok(await personOf(tournament, drawn.homeEntryId!).act(league, 'report', score(drawn.id, 1, 1)));
  // The bell leads to the table, where the match is.
  const asked = await personOf(tournament, drawn.awayEntryId!).bell();
  assert.deepEqual(asked.fresh.map(notificationAddress), [`/tournaments/${league}/table?match=${drawn.id}`]);
  await ok(await personOf(tournament, drawn.awayEntryId!).act(league, 'confirm', { matchId: drawn.id, revision: '1' }));
  for (const match of rest) await ok(await otto.act(league, 'result', score(match.id, 2, 0)));
  tournament = await otto.read(league);
  assert.equal(tournament.finished, true);
  assert.equal(tournament.matches.find((match) => match.id === drawn.id)!.homeScore, 1);

  // The system is fixed from the start on.
  assert.deepEqual(await reasonOf(await otto.act(league, 'update', { ...fields, format: 'knockout' })),
    [409, 'Turniersystem, Höchstzahl, Gruppen und Spiel um Platz 3 stehen ab dem Start fest.']);

  // Group stage: two groups need six.
  const grouped = { title: 'Gruppencup', format: 'groups', maxParticipants: '6', groupCount: '2', advancing: '2' };
  const short = await create({ ...grouped, title: 'Fünf' }, 5);
  assert.deepEqual(await reasonOf(await otto.act(short, 'draw')), [409, 'Für 2 Gruppen braucht es mindestens 6 Teilnehmer.']);

  const cup = await create(grouped, 6);
  await start(cup);
  tournament = await otto.read(cup);
  assert.equal(tournament.matches.length, 6);
  assert.deepEqual(tournament.competitors.map((entry) => entry.group).sort(), [1, 1, 1, 2, 2, 2]);

  assert.deepEqual(await reasonOf(await otto.act(cup, 'start-knockout')), [409, 'Es fehlen noch Ergebnisse in den Gruppen.']);
  // The better seed wins every group match, so in each group the seeds are the places.
  const seedOf = (entryId: string) => tournament.competitors.find((entry) => entry.entryId === entryId)!.seed!;
  for (const match of tournament.matches) {
    const homeWins = seedOf(match.homeEntryId!) < seedOf(match.awayEntryId!);
    await ok(await otto.act(cup, 'result', score(match.id, homeWins ? 2 : 0, homeWins ? 0 : 2)));
  }
  assert.equal((await otto.read(cup)).finished, false, 'the knockout is still missing');
  assert.equal((await anna.act(cup, 'start-knockout')).status, 403);
  await ok(await otto.act(cup, 'start-knockout'));
  assert.deepEqual(await reasonOf(await otto.act(cup, 'start-knockout')), [409, 'Die K.-o.-Phase läuft schon.']);

  tournament = await otto.read(cup);
  const tables = () => groupTables(tournament.competitors, tournament.matches);
  const [groupA, groupB] = tables() as [ReturnType<typeof tables>[number], ReturnType<typeof tables>[number]];
  const knockout = () => tournament.matches.filter((match) => match.group === null);
  const semi = (position: number) => knockout().find((match) => match.round === 1 && match.position === position)!;
  assert.equal(knockout().length, 3);
  assert.deepEqual([semi(0).homeEntryId, semi(0).awayEntryId], [groupA.rows[0]!.entryId, groupB.rows[1]!.entryId]);
  assert.deepEqual([semi(1).homeEntryId, semi(1).awayEntryId], [groupB.rows[0]!.entryId, groupA.rows[1]!.entryId]);

  // A semi-final is played. Then a correction in group A keeps the winner of that match but reorders the table.
  await ok(await otto.act(cup, 'result', score(semi(0).id, 2, 1)));
  const [first, second, third] = groupA.rows.map((row) => row.entryId) as [string, string, string];
  const between = (one: string, other: string) => tournament.matches.find((match) => match.group === 1
    && [match.homeEntryId, match.awayEntryId].includes(one) && [match.homeEntryId, match.awayEntryId].includes(other))!;
  const win = (match: TournamentMatch, winner: string, points: number) =>
    score(match.id, match.homeEntryId === winner ? points : 0, match.awayEntryId === winner ? points : 0);
  // The third now beats the first: all three have one win.
  await ok(await otto.act(cup, 'correct', { ...win(between(first, third), third, 1), dependents: semi(0).id }));
  tournament = await otto.read(cup);
  assert.equal(semi(0).homeScore, 2, 'the first of the group is still first, so the semi-final stands');

  // The second still beats the third, now by far: it passes everybody.
  const correction = win(between(second, third), second, 20);
  assert.deepEqual(await reasonOf(await otto.act(cup, 'correct', { ...correction, dependents: '' })),
    [409, 'Inzwischen sind weitere Spiele betroffen. Prüfe die neue Liste.']);
  await ok(await otto.act(cup, 'correct', { ...correction, dependents: semi(0).id }));
  tournament = await otto.read(cup);
  assert.equal(semi(0).homeEntryId, second, 'the new group winner stands in the tree');
  assert.equal(semi(0).homeScore, null);

  // A drop-out during the knockout can be taken back.
  const leaving = semi(1).homeEntryId!;
  await ok(await otto.act(cup, 'drop-out', { entryId: leaving }));
  tournament = await otto.read(cup);
  assert.equal(semi(1).walkover, 'away');
  await ok(await otto.act(cup, 'reinstate', { entryId: leaving, dependents: semi(1).id }));

  // One from before it cannot.
  const other = await create({ ...grouped, title: 'Zweiter Cup' }, 6);
  await start(other);
  tournament = await otto.read(other);
  const gone = tournament.competitors[0]!.entryId;
  await ok(await otto.act(other, 'drop-out', { entryId: gone }));
  tournament = await otto.read(other);
  for (const match of tournament.matches.filter((entry) => entry.walkover === null)) {
    await ok(await otto.act(other, 'result', score(match.id, 1, 0)));
  }
  await ok(await otto.act(other, 'start-knockout'));
  assert.deepEqual(await reasonOf(await otto.act(other, 'reinstate', { entryId: gone, dependents: '' })),
    [409, 'Die K.-o.-Phase läuft schon. Dieses Ausscheiden lässt sich nicht mehr zurücknehmen.']);
});
