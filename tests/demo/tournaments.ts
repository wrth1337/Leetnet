// One tournament of every format and state: a running knockout with a result for the participant to confirm, a half
// played round robin, a group stage, a leaderboard, a finished team tournament and one that is open for teams.
// The leaders draw by chance, so the demo sets the seeding itself and always looks the same.
import { getDatabasePool } from '../../src/server/database';
import { setRoundTimes, start } from '../../src/server/tournament-bracket';
import { enterAttempt, reportAttempt } from '../../src/server/tournament-leaderboard';
import { confirmResult, reportResult } from '../../src/server/tournament-results';
import { foundTeam, invite, joinTeam } from '../../src/server/tournament-teams';
import { closeRegistration, createTournament, register } from '../../src/server/tournaments';
import { saved, type DemoContext } from './context';
import { demoParticipant } from './party';

type Match = { id: string; round: number; position: number; home: string; away: string };

export async function seedTournaments(context: DemoContext): Promise<void> {
  const { t, admin, actor, ago, localInput } = context;
  const database = getDatabasePool();
  const jule = actor(demoParticipant);
  const nicknameOf = new Map((await database.query<{ id: string; nickname: string }>(
    'SELECT id::text AS id, nickname FROM accounts',
  )).rows.map((row) => [row.id, row.nickname]));
  const actorOfId = (id: string) => actor(nicknameOf.get(id)!);

  // Registration is open on creation, so a tournament that has started is set back afterwards.
  const create = async (fields: Partial<Parameters<typeof createTournament>[1]> & { title: string; format: string }) => {
    const result = saved(await createTournament(admin, {
      maxParticipants: '8', startsAt: localInput(-200), registrationClosesAt: localInput(-180),
      location: '', gameMode: '', rules: '', ...fields,
    }));
    if (!('id' in result)) throw new Error(`Rejected: ${JSON.stringify(result)}`);
    return result.id;
  };
  const setTimes = (id: string, startsMinutesAgo: number) => database.query(
    `UPDATE tournaments SET starts_at = $2, registration_closes_at = $3, started_at = CASE WHEN started_at IS NOT NULL THEN $4::timestamptz END
     WHERE id = $1`,
    [id, ago(startsMinutesAgo), ago(startsMinutesAgo + 20), ago(startsMinutesAgo - 5)],
  );

  // The order of registration is the seeding.
  const run = async (id: string) => {
    saved(await closeRegistration(admin, id));
    const { rows } = await database.query<{ id: string }>(
      `UPDATE tournament_entries e SET seed = s.seed
       FROM (SELECT id, row_number() OVER (ORDER BY registered_at, id) AS seed FROM tournament_entries WHERE tournament_id = $1) s
       WHERE e.id = s.id RETURNING e.id::text AS id, e.seed`, [id],
    );
    await database.query('UPDATE tournaments SET drawn_entries = $2 WHERE id = $1', [id, rows.length]);
    const { rows: seeding } = await database.query<{ id: string }>(
      'SELECT id::text AS id FROM tournament_entries WHERE tournament_id = $1 ORDER BY seed', [id],
    );
    saved(await start(admin, id, seeding.map((entry) => entry.id).join(',')));
  };

  // The matches without a result whose two sides are known, with the accounts that report for them.
  const openMatches = async (id: string): Promise<Match[]> => (await database.query<Match>(
    `SELECT m.id::text AS id, m.round, m.position, coalesce(h.account_id, ht.captain_id)::text AS home,
            coalesce(a.account_id, at.captain_id)::text AS away
     FROM tournament_matches m
     JOIN tournament_entries h ON h.id = m.home_entry_id LEFT JOIN tournament_teams ht ON ht.id = h.team_id
     JOIN tournament_entries a ON a.id = m.away_entry_id LEFT JOIN tournament_teams at ON at.id = a.team_id
     WHERE m.tournament_id = $1 AND m.home_score IS NULL ORDER BY m.round, m.group_number, m.position`, [id],
  )).rows;

  const report = async (id: string, match: Match, by: string, home: number, away: number) =>
    saved(await reportResult(actorOfId(by), id, match.id, String(home), String(away)));
  // Reported by one side and confirmed by the other; the participant wins where playing.
  const play = async (id: string, match: Match, loserScore = 1) => {
    const homeWins = match.away !== jule.id && (match.home === jule.id || (match.round + match.position) % 3 !== 0);
    const [home, away] = homeWins ? [2, loserScore] : [loserScore, 2];
    await report(id, match, match.home, home, away);
    const { rows: [row] } = await database.query<{ revision: number }>(
      'SELECT revision FROM tournament_match_reports WHERE match_id = $1', [match.id],
    );
    saved(await confirmResult(actorOfId(match.away), id, match.id, String(row!.revision)));
  };

  const registerAll = async (id: string, nicknames: string[]) => {
    for (const nickname of nicknames) saved(await register(actor(nickname), id));
  };

  const kart = await create({
    title: 'Mario Kart 8', format: 'knockout', location: t('Halle, Tisch 4', 'Hall, table 4'), gameMode: 'Best of 3',
    rules: t('Gespielt wird mit Standardeinstellungen.', 'Default settings apply.'),
  });
  const rocket = await create({
    title: 'Rocket League', format: 'knockout', entryKind: 'team', teamSize: '3', substitutes: '1',
    location: t('Halle, Reihe A', 'Hall, row A'),
  });
  const trackmania = await create({
    title: 'Trackmania', format: 'leaderboard', scoring: 'time', attemptLimit: '3', startsAt: localInput(120),
    maxParticipants: '', location: t('Foyer', 'Lobby'),
  });

  await registerAll(kart, ['Tobi', demoParticipant, 'Byte', 'Nova', 'Sushi', 'Hex', 'Rocket', 'Bea']);
  await run(kart);
  for (const match of await openMatches(kart)) await play(kart, match);
  // The semifinal of the participant is reported by the opponent and waits for the confirmation.
  for (const match of await openMatches(kart)) {
    const opponent = match.home === jule.id ? match.away : match.away === jule.id ? match.home : null;
    if (opponent) await report(kart, match, opponent, match.home === opponent ? 2 : 1, match.home === opponent ? 1 : 2);
    else await play(kart, match);
  }
  saved(await setRoundTimes(admin, kart, '1', (key) => (key === 'final' ? localInput(-35) : '')));
  await setTimes(kart, 40);

  const [first, second] = [['Turbo', t('Die Boostkönige', 'Boost kings')], ['Wombat', 'Octane Crew']] as const;
  for (const [captain, name] of [first, second, ['Sushi', t('Torwarte', 'Keepers')] as const]) {
    saved(await foundTeam(actor(captain), rocket, name, true));
  }
  const teamsOf = async (tournament: string) => new Map((await database.query<{ id: string; name: string }>(
    'SELECT id::text AS id, name FROM tournament_teams WHERE tournament_id = $1', [tournament],
  )).rows.map((row) => [row.name, row.id]));
  const rocketTeams = await teamsOf(rocket);
  saved(await joinTeam(actor('Fizz'), rocket, rocketTeams.get(first[1])));
  saved(await joinTeam(actor('Olli'), rocket, rocketTeams.get(first[1])));
  saved(await joinTeam(actor('Ping'), rocket, rocketTeams.get(second[1])));
  saved(await invite(actor('Sushi'), rocket, rocketTeams.get(t('Torwarte', 'Keepers')), jule.id));

  for (const nickname of [demoParticipant, 'Kabelsalat', 'Mimi', 'Rocket']) saved(await register(actor(nickname), trackmania));
  for (const [nickname, value] of [[demoParticipant, '1:24,31'], ['Kabelsalat', '1:22,08'], ['Mimi', '1:27,90']] as const) {
    saved(await reportAttempt(actor(nickname), trackmania, value));
  }
  const { rows: entries } = await database.query<{ id: string; account: string }>(
    'SELECT id::text AS id, account_id::text AS account FROM tournament_entries WHERE tournament_id = $1', [trackmania],
  );
  for (const [nickname, value] of [['Kabelsalat', '1:21,55'], ['Rocket', '1:25,02']] as const) {
    saved(await enterAttempt(admin, trackmania, entries.find((entry) => entry.account === actor(nickname).id)!.id, value));
  }
  await setTimes(trackmania, 120);

  const table = await create({
    title: t('Tischkicker', 'Table football'), format: 'round_robin', maxParticipants: '6', location: t('Foyer', 'Lobby'),
  });
  await registerAll(table, [demoParticipant, 'Pixel', 'Lumi', 'Domi', 'Momo', 'Uwe']);
  await run(table);
  for (const match of (await openMatches(table)).slice(0, 7)) await play(table, match, 0);
  await setTimes(table, 180);

  const empires = await create({
    title: 'Age of Empires II', format: 'groups', groupCount: '2', advancing: '2', location: t('Halle, Reihe C', 'Hall, row C'),
  });
  await registerAll(empires, ['Hex', demoParticipant, 'Kiwi', 'Glitch', 'Sven', 'Lotte', 'Pepper', 'Jonsi']);
  await run(empires);
  for (const match of (await openMatches(empires)).slice(0, 8)) await play(empires, match, 0);
  await setTimes(empires, 150);

  const strike = await create({
    title: 'Counter-Strike 1.6', format: 'knockout', entryKind: 'team', teamSize: '2', substitutes: '0', thirdPlace: 'on',
    location: t('Halle, Reihe B', 'Hall, row B'),
  });
  const strikeTeams = [
    [demoParticipant, 'Byte', 'Headshot AG'], ['Pixel', 'Hex', t('Die Camper', 'The campers')],
    ['Rocket', 'Lumi', 'Rush B'], ['Kiwi', 'Sven', t('Flashbang-Fans', 'Flashbang fans')],
  ] as const;
  for (const [captain, mate, name] of strikeTeams) {
    saved(await foundTeam(actor(captain), strike, name, true));
    saved(await joinTeam(actor(mate), strike, (await teamsOf(strike)).get(name)));
  }
  await run(strike);
  for (let round = await openMatches(strike); round.length > 0; round = await openMatches(strike)) {
    for (const match of round) await play(strike, match);
  }
  await setTimes(strike, 20 * 60);
}
