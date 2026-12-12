// Drawing, starting and playing a tournament: group matches and the knockout. All of it is the leaders' and runs through
// changeTournament, which locks the tournament; the rules are in domain/tournament-knockout and tournament-groups.
import 'server-only';
import { randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';
import { isEntityId } from '@/domain/entity-id';
import { parseBerlinLocalTime } from '@/domain/schedule';
import {
  currentSeeding, drawProblem, drawSeeding, isDecided, knockoutPlan, moveSeed, parseScore, resultProblem,
  roundOutOfOrder, startProblem, type RoundKey, type RoundTimes, type Side,
} from '@/domain/tournament-knockout';
import {
  knockoutStartProblem, settleTournament, type Course, type Override, type SettledMatch,
} from '@/domain/tournament-corrections';
import { assignGroups, hasGroups, knockoutSize, roundRobinSchedule, timedRoundKeys } from '@/domain/tournament-groups';
import { parseRevision, reportChangedSince, type MatchReport } from '@/domain/tournament-results';
import {
  canManageTournaments, hasStarted, type Competitor, type TournamentDetail, type TournamentMatch,
  type TournamentPerson,
} from '@/domain/tournaments';
import { getDatabasePool } from './database';
import {
  actorSql, changeTournament, withdrawnInGroupsSql, type Locked, type TournamentRejection,
} from './tournament-change';

type Actor = Parameters<typeof canManageTournaments>[0] & { id: string };
type Result = Promise<TournamentRejection | 'saved'>;

const matchColumns = `m.id::text AS id, m.round, m.position, m.third_place AS "thirdPlace", m.group_number AS "group",
  m.home_entry_id::text AS "homeEntryId", m.away_entry_id::text AS "awayEntryId",
  m.home_score AS "homeScore", m.away_score AS "awayScore", m.walkover`;

type MatchRow = Omit<TournamentMatch, 'decidedAt' | 'decidedBy' | 'report'>;

type Bracket = Pick<TournamentDetail, 'roundTimes' | 'competitors' | 'matches' | 'seeding' | 'seedingOutdated'>;

type BracketSource = { id: string; drawnEntries: number | null; started: boolean };

// Rows of a query over several tournaments, by tournament.
function groupByTournament<Row extends { tournamentId: string }>(rows: readonly Row[]): Map<string, Row[]> {
  const grouped = new Map<string, Row[]>();
  for (const row of rows) {
    const group = grouped.get(row.tournamentId);
    if (group) group.push(row);
    else grouped.set(row.tournamentId, [row]);
  }
  return grouped;
}

// Everything the bracket shows, for several tournaments with five queries in all. The seeding is the leaders' preview
// until the start.
export async function readBrackets(
  viewer: { id: string }, sources: readonly BracketSource[], canManage: boolean,
): Promise<Map<string, Bracket>> {
  if (sources.length === 0) return new Map();
  const pool = getDatabasePool();
  const ids = sources.map((source) => source.id);
  const [{ rows: entryRows }, { rows: playerRows }, { rows: matchRows }, reports, { rows: timeRows }] = await Promise.all([
    pool.query<{
      tournamentId: string; id: string; seed: number | null; name: string; actorId: string; withdrawn: boolean;
      withdrawnInGroups: boolean; group: number | null;
    }>(
      `SELECT e.tournament_id::text AS "tournamentId", e.id::text AS id, e.seed, e.group_number AS "group",
         coalesce(team.name, a.nickname) AS name,
         coalesce(e.account_id, team.captain_id)::text AS "actorId", e.withdrawn_at IS NOT NULL AS withdrawn,
         ${withdrawnInGroupsSql('e', 't')} AS "withdrawnInGroups"
       FROM tournament_entries e
       JOIN tournaments t ON t.id = e.tournament_id
       LEFT JOIN accounts a ON a.id = e.account_id
       LEFT JOIN tournament_teams team ON team.id = e.team_id
       WHERE e.tournament_id = ANY($1::bigint[]) ORDER BY e.registered_at, e.id`,
      [ids],
    ),
    pool.query<TournamentPerson & { tournamentId: string; entryId: string }>(
      `SELECT e.tournament_id::text AS "tournamentId", e.id::text AS "entryId", a.id::text AS "accountId", a.nickname,
         a.first_name AS "firstName", a.last_name AS "lastName", a.seat
       FROM tournament_entries e
       LEFT JOIN tournament_team_members m ON m.team_id = e.team_id
       JOIN accounts a ON a.id = coalesce(e.account_id, m.account_id)
       WHERE e.tournament_id = ANY($1::bigint[]) ORDER BY m.joined_at, a.id`,
      [ids],
    ),
    pool.query<MatchRow & { tournamentId: string; decidedAt: Date | null; deciderId: string | null; decider: string | null }>(
      `SELECT m.tournament_id::text AS "tournamentId", ${matchColumns}, m.decided_at AS "decidedAt",
         a.id::text AS "deciderId", a.nickname AS decider
       FROM tournament_matches m LEFT JOIN accounts a ON a.id = m.decided_by
       WHERE m.tournament_id = ANY($1::bigint[]) ORDER BY m.round, m.third_place DESC, m.position`,
      [ids],
    ),
    readReports(ids),
    pool.query<{ tournamentId: string; key: RoundKey; startsAt: Date }>(
      `SELECT tournament_id::text AS "tournamentId", round_key AS key, starts_at AS "startsAt"
       FROM tournament_round_times WHERE tournament_id = ANY($1::bigint[])`,
      [ids],
    ),
  ]);
  const entriesOf = groupByTournament(entryRows);
  const playersOf = groupByTournament(playerRows);
  const matchesOf = groupByTournament(matchRows);
  const timesOf = groupByTournament(timeRows);
  return new Map(sources.map(({ id, drawnEntries, started }) => {
    const entries = entriesOf.get(id) ?? [];
    const players = playersOf.get(id) ?? [];
    const competitors: Competitor[] = entries.map((entry) => {
      const members = players
        .filter((player) => player.entryId === entry.id)
        .map(({ accountId, nickname, firstName, lastName, seat }) => ({ accountId, nickname, firstName, lastName, seat }));
      return {
        entryId: entry.id, name: entry.name, actorId: entry.actorId, withdrawn: entry.withdrawn,
        withdrawnInGroups: entry.withdrawnInGroups, group: entry.group,
        // Before the start the seeding is the leaders' preview.
        seed: started ? entry.seed : null,
        mine: members.some((member) => member.accountId === viewer.id), members,
      };
    });
    const seeding = canManage && !started ? currentSeeding(entries, drawnEntries) : null;
    return [id, {
      competitors,
      matches: (matchesOf.get(id) ?? []).map(({ tournamentId, decidedAt, deciderId, decider, ...match }) => ({
        // The tournament is known from where the row was grouped.
        ...(void tournamentId, match),
        report: reports.get(match.id) ?? null,
        decidedAt: decidedAt?.toISOString() ?? null,
        decidedBy: deciderId ? { id: deciderId, nickname: decider! } : null,
      })),
      roundTimes: Object.fromEntries((timesOf.get(id) ?? []).map((time) => [time.key, time.startsAt.toISOString()])),
      seeding,
      seedingOutdated: canManage && !started && drawnEntries !== null && !seeding,
    }];
  }));
}

export async function readBracket(
  viewer: { id: string }, tournamentId: string, canManage: boolean, drawnEntries: number | null, started: boolean,
): Promise<Bracket> {
  const brackets = await readBrackets(viewer, [{ id: tournamentId, drawnEntries, started }], canManage);
  return brackets.get(tournamentId)!;
}

// The reports of tournaments, by match.
async function readReports(tournamentIds: readonly string[]): Promise<Map<string, MatchReport>> {
  const { rows } = await getDatabasePool().query<{
    matchId: string; side: Side; homeScore: number; awayScore: number; revision: number; reportedAt: Date;
    reporterId: string; reporter: string;
    disputedAt: Date | null; disputerId: string | null; disputer: string | null; reason: string | null;
  }>(
    `SELECT r.match_id::text AS "matchId", r.side, r.home_score AS "homeScore", r.away_score AS "awayScore",
       r.revision, r.reported_at AS "reportedAt", a.id::text AS "reporterId", a.nickname AS reporter,
       r.disputed_at AS "disputedAt", d.id::text AS "disputerId", d.nickname AS disputer, r.dispute_reason AS reason
     FROM tournament_match_reports r
     JOIN tournament_matches m ON m.id = r.match_id
     JOIN accounts a ON a.id = r.reported_by
     LEFT JOIN accounts d ON d.id = r.disputed_by
     WHERE m.tournament_id = ANY($1::bigint[])`,
    [tournamentIds],
  );
  return new Map(rows.map((row) => [row.matchId, {
    side: row.side, homeScore: row.homeScore, awayScore: row.awayScore, revision: row.revision,
    reporter: { id: row.reporterId, nickname: row.reporter },
    reportedAt: row.reportedAt.toISOString(),
    dispute: row.disputedAt
      ? { by: { id: row.disputerId!, nickname: row.disputer! }, at: row.disputedAt.toISOString(), reason: row.reason }
      : null,
  }]));
}

// A change only leaders make.
export const lead = (account: Actor, id: string, work: (client: PoolClient, tournament: Locked) => Result): Result =>
  canManageTournaments(account) ? changeTournament(id, work) : Promise.resolve('forbidden');

async function loadEntries(client: PoolClient, tournamentId: string) {
  const { rows } = await client.query<{ id: string; seed: number | null }>(
    'SELECT id::text AS id, seed FROM tournament_entries WHERE tournament_id = $1 ORDER BY registered_at, id',
    [tournamentId],
  );
  return rows;
}

// The first of `order` gets seed 1.
async function saveSeeding(client: PoolClient, tournamentId: string, order: readonly string[]) {
  await client.query(
    `UPDATE tournament_entries e SET seed = s.seed
     FROM unnest($2::bigint[]) WITH ORDINALITY AS s(id, seed)
     WHERE e.tournament_id = $1 AND e.id = s.id`,
    [tournamentId, order],
  );
  await client.query('UPDATE tournaments SET drawn_entries = $2 WHERE id = $1', [tournamentId, order.length]);
}

export const draw = (account: Actor, id: string): Result => lead(account, id, async (client, tournament) => {
  const problem = drawProblem(tournament.state, tournament.entryCount, tournament);
  if (problem) return problem;
  const entries = await loadEntries(client, id);
  await saveSeeding(client, id, drawSeeding(entries.map((entry) => entry.id), (maximum) => randomInt(maximum)));
  return 'saved';
});

// A list as the sender saw it, such as the seeding: ids separated by commas.
export const shownIds = (value: unknown) => (typeof value === 'string' && value ? value.split(',') : []);

export const moveInSeeding = (
  account: Actor, id: string, entryId: unknown, direction: unknown, shown: unknown,
): Result => lead(account, id, async (client, tournament) => {
  const seeding = currentSeeding(await loadEntries(client, id), tournament.drawnEntries);
  const problem = startProblem(tournament.state, tournament.entryCount, seeding, shownIds(shown), tournament);
  if (problem) return problem;
  const moved = typeof entryId === 'string' && (direction === 'up' || direction === 'down')
    ? moveSeed(seeding!, entryId, direction) : null;
  if (!moved) return 'seeding-changed';
  await saveSeeding(client, id, moved);
  return 'saved';
});

type NewMatch = {
  group: number | null; round: number; position: number; thirdPlace: boolean; home: string | null; away: string | null;
};

const insertMatch = (client: PoolClient, tournamentId: string, match: NewMatch) => client.query(
  `INSERT INTO tournament_matches
     (tournament_id, group_number, round, position, third_place, home_entry_id, away_entry_id)
   VALUES ($1, $2, $3, $4, $5, $6, $7)`,
  [tournamentId, match.group, match.round, match.position, match.thirdPlace, match.home, match.away],
);

// Splits the seeding into groups and creates every match of them; a round robin is one group.
async function startGroups(client: PoolClient, tournamentId: string, seeding: readonly string[], groupCount: number) {
  for (const [index, members] of assignGroups(seeding, groupCount).entries()) {
    const group = index + 1;
    await client.query('UPDATE tournament_entries SET group_number = $2 WHERE id = ANY($1::bigint[])', [members, group]);
    for (const { matchday, position, home, away } of roundRobinSchedule(members.length)) {
      await insertMatch(client, tournamentId, {
        group, round: matchday, position, thirdPlace: false, home: members[home]!, away: members[away]!,
      });
    }
  }
}

// Creates all matches that are known at the start in one transaction. A second start finds the tournament running and
// changes nothing.
export const start = (account: Actor, id: string, shown: unknown): Result =>
  lead(account, id, async (client, tournament) => {
    const seeding = currentSeeding(await loadEntries(client, id), tournament.drawnEntries);
    const problem = startProblem(tournament.state, tournament.entryCount, seeding, shownIds(shown), tournament);
    if (problem) return problem;
    if (hasGroups(tournament.format)) {
      await startGroups(client, id, seeding!, tournament.groupCount ?? 1);
    } else {
      const entryOf = (seed: number | null) => (seed === null ? null : seeding![seed - 1]!);
      for (const match of knockoutPlan(seeding!.length, tournament.thirdPlace)) {
        await insertMatch(client, id, { ...match, group: null, home: entryOf(match.home), away: entryOf(match.away) });
      }
    }
    // Times of rounds that do not exist with this many entries, or that became the first one, are dropped.
    await client.query(
      'DELETE FROM tournament_round_times WHERE tournament_id = $1 AND NOT round_key = ANY($2)',
      [id, timedRoundKeys(tournament, seeding!.length)],
    );
    await client.query('UPDATE tournaments SET started_at = $2, updated_at = $2 WHERE id = $1', [id, tournament.now]);
    return 'saved';
  });

// Creates the knockout after the group stage; the tables decide who stands where, and whoever has no opponent moves on.
export const startKnockout = (account: Actor, id: string): Result => lead(account, id, async (client, tournament) => {
  const problem = knockoutStartProblem(tournament.state, tournament, await loadMatches(client, id));
  if (problem) return problem;
  for (const match of knockoutPlan(knockoutSize(tournament, tournament.entryCount), tournament.thirdPlace)) {
    await insertMatch(client, id, { ...match, group: null, home: null, away: null });
  }
  await client.query(
    'UPDATE tournaments SET knockout_started_at = $2, updated_at = $2 WHERE id = $1', [id, tournament.now],
  );
  await saveTree(client, tournament, await settleTree(client, tournament, id), account.id);
  return 'saved';
});

// The first round whose stored time would come before the new start of the tournament, or null if none would.
export async function roundBeforeStart(
  client: PoolClient, tournamentId: string, startsAt: Date, keys: readonly RoundKey[],
): Promise<RoundKey | null> {
  const { rows } = await client.query<{ key: RoundKey; startsAt: Date }>(
    'SELECT round_key AS key, starts_at AS "startsAt" FROM tournament_round_times WHERE tournament_id = $1',
    [tournamentId],
  );
  return roundOutOfOrder(Object.fromEntries(rows.map((row) => [row.key, row.startsAt])), startsAt, keys);
}

// Replaces the times of all rounds; an empty field means no time. Before the start the rounds that the maximum
// allows can be set.
export const setRoundTimes = (account: Actor, id: string, field: (key: RoundKey) => unknown): Result =>
  lead(account, id, async (client, tournament) => {
    const { state } = tournament;
    if (state === 'cancelled' || state === 'finished') return state;
    const keys = timedRoundKeys(tournament, hasStarted(state) ? tournament.entryCount : tournament.maxParticipants ?? 0);
    const times: RoundTimes = {};
    for (const key of keys) {
      const value = field(key);
      if (typeof value !== 'string' || !value.trim()) continue;
      const time = parseBerlinLocalTime(value.trim());
      if (!time) return 'round-time';
      times[key] = time;
    }
    const early = roundOutOfOrder(times, tournament.startsAt, keys);
    if (early) return { roundOrder: early };
    await client.query('DELETE FROM tournament_round_times WHERE tournament_id = $1', [id]);
    for (const [key, time] of Object.entries(times)) {
      await client.query(
        'INSERT INTO tournament_round_times (tournament_id, round_key, starts_at) VALUES ($1, $2, $3)', [id, key, time],
      );
    }
    return 'saved';
  });

export type StoredMatch = MatchRow & {
  homeActorId: string | null;
  awayActorId: string | null;
  report: { side: Side; homeScore: number; awayScore: number; revision: number; dispute: object | null } | null;
};

// The matches of the locked tournament, or only one, with who acts for their sides and their reports.
export async function loadMatches(client: PoolClient, tournamentId: string, matchId: string | null = null): Promise<StoredMatch[]> {
  const { rows } = await client.query<MatchRow & {
    homeActorId: string | null; awayActorId: string | null; side: Side | null; reportHome: number; reportAway: number;
    revision: number; disputed: boolean;
  }>(
    `SELECT ${matchColumns}, ${actorSql('m.home_entry_id')}::text AS "homeActorId",
       ${actorSql('m.away_entry_id')}::text AS "awayActorId", r.side, r.home_score AS "reportHome",
       r.away_score AS "reportAway", r.revision, r.disputed_at IS NOT NULL AS disputed
     FROM tournament_matches m LEFT JOIN tournament_match_reports r ON r.match_id = m.id
     WHERE m.tournament_id = $1 AND ($2::bigint IS NULL OR m.id = $2)`,
    [tournamentId, matchId],
  );
  return rows.map(({ side, reportHome, reportAway, revision, disputed, ...match }) => ({
    ...match,
    report: side && { side, homeScore: reportHome, awayScore: reportAway, revision, dispute: disputed ? {} : null },
  }));
}

// One match, or null if the tournament has no such match.
export async function loadMatch(client: PoolClient, tournamentId: string, matchId: unknown): Promise<StoredMatch | null> {
  if (typeof matchId !== 'string' || !isEntityId(matchId)) return null;
  const [match] = await loadMatches(client, tournamentId, matchId);
  return match ?? null;
}

// Every match as it follows from the results and drop-outs, with one result replaced or one entry back in. Writes
// nothing; saveTree does.
export async function settleTree(
  client: PoolClient, tournament: Locked, tournamentId: string,
  { override, reinstated }: { override?: Override; reinstated?: string } = {},
): Promise<SettledMatch<StoredMatch>[]> {
  const matches = await loadMatches(client, tournamentId);
  const { rows } = await client.query<Course['entries'][number]>(
    `SELECT e.id::text AS "entryId", e.group_number AS "group", e.seed, e.withdrawn_at IS NOT NULL AS withdrawn,
       ${withdrawnInGroupsSql('e', 't')} AS "withdrawnInGroups"
     FROM tournament_entries e JOIN tournaments t ON t.id = e.tournament_id WHERE e.tournament_id = $1`,
    [tournamentId],
  );
  const entries = rows.map((entry) =>
    (entry.entryId === reinstated ? { ...entry, withdrawn: false, withdrawnInGroups: false } : entry));
  return settleTournament({ ...tournament, entries }, matches, override);
}

// Stores what changed: winners move on, walkovers appear, and matches with other opponents are emptied.
export async function saveTree(
  client: PoolClient, tournament: Locked, settled: readonly SettledMatch<StoredMatch>[], accountId: string,
) {
  for (const { match, next, changed, dropsReport, newDecision } of settled) {
    if (dropsReport) {
      await client.query('DELETE FROM tournament_match_reports WHERE match_id = $1', [match.id]);
      // The report leaves the bell of whoever it was waiting for.
      for (const actorId of [match.homeActorId, match.awayActorId]) if (actorId) tournament.notify(actorId);
    }
    if (!changed) continue;
    // A result that stays keeps who decided it and when.
    const kept = !newDecision && isDecided(next);
    await client.query(
      `UPDATE tournament_matches SET home_entry_id = $2, away_entry_id = $3, home_score = $4, away_score = $5,
         walkover = $6, decided_by = CASE WHEN $7 THEN decided_by ELSE $8::bigint END,
         decided_at = CASE WHEN $7 THEN decided_at ELSE $9::timestamptz END
       WHERE id = $1`,
      [
        match.id, next.homeEntryId, next.awayEntryId, next.homeScore, next.awayScore, next.walkover, kept,
        newDecision ? accountId : null, newDecision ? tournament.now : null,
      ],
    );
  }
}

// A leader's result counts at once and replaces a report, but only the one they were shown.
export const enterResult = (
  account: Actor, id: string, matchId: unknown, homeScore: unknown, awayScore: unknown, shownRevision: unknown,
): Result => lead(account, id, async (client, tournament) => {
  const match = await loadMatch(client, id, matchId);
  if (!match) return 'match-gone';
  const [home, away] = [parseScore(homeScore), parseScore(awayScore)];
  const problem = resultProblem(tournament.state, match, home, away);
  if (problem) return problem;
  if (reportChangedSince(match, parseRevision(shownRevision))) return 'report-changed';
  const override = { matchId: match.id, homeScore: home!, awayScore: away! };
  await saveTree(client, tournament, await settleTree(client, tournament, id, { override }), account.id);
  return 'saved';
});
