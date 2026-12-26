// Drawing, starting and playing a tournament: group matches and the knockout. All of it is the leaders' and runs through
// changeTournament, which locks the tournament; the rules are in domain/tournament-knockout and tournament-groups.
import 'server-only';
import { randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';
import { parseVersion, type VersionConflict } from '@/domain/edit-version';
import { isEntityId } from '@/domain/entity-id';
import { parseBerlinLocalTime, toBerlinLocalInput } from '@/domain/schedule';
import {
  currentSeeding, drawProblem, drawSeeding, isDecided, knockoutPlan, moveSeed, parseScore, resultProblem,
  roundOutOfOrder, startProblem, type RoundKey, type RoundTimes, type Side,
} from '@/domain/tournament-knockout';
import {
  knockoutStartProblem, settleTournament, type Course, type Override, type SettledMatch,
} from '@/domain/tournament-corrections';
import { assignGroups, hasGroups, knockoutSize, roundRobinSchedule, timedRoundKeys } from '@/domain/tournament-groups';
import { reportChangedSince } from '@/domain/tournament-results';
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

type PlayerJson = TournamentPerson & { disabled: boolean };

type EntryJson = {
  id: string; seed: number | null; group: number | null; name: string; actorId: string; withdrawn: boolean;
  withdrawnInGroups: boolean; solo: boolean; players: PlayerJson[];
};

type ReportJson = {
  side: Side; homeScore: number; awayScore: number; revision: number; reportedAt: string;
  reporter: { id: string; nickname: string };
  dispute: { by: { id: string; nickname: string }; at: string; reason: string | null } | null;
};

type MatchJson = MatchRow & {
  decidedAt: string | null; decidedBy: { id: string; nickname: string } | null; report: ReportJson | null;
};

// JSON spells timestamps in its own way.
const isoTime = (time: string) => new Date(time).toISOString();

// The entries of a tournament `t`, each with its players: the account of a single entry, or the members of its team.
const entriesSql = `coalesce((
  SELECT json_agg(json_build_object(
    'id', e.id::text, 'seed', e.seed, 'group', e.group_number, 'name', coalesce(team.name, a.nickname),
    'actorId', coalesce(e.account_id, team.captain_id)::text, 'withdrawn', e.withdrawn_at IS NOT NULL,
    'withdrawnInGroups', ${withdrawnInGroupsSql('e', 't')}, 'solo', e.account_id IS NOT NULL,
    'players', (
      SELECT coalesce(json_agg(json_build_object(
        'accountId', p.id::text, 'nickname', p.nickname, 'firstName', p.first_name, 'lastName', p.last_name,
        'seat', p.seat, 'disabled', p.status = 'disabled') ORDER BY p.joined_at NULLS LAST, p.id), '[]')
      FROM (
        SELECT x.id, x.nickname, x.first_name, x.last_name, x.seat, x.status, NULL::timestamptz AS joined_at
        FROM accounts x WHERE x.id = e.account_id
        UNION ALL
        SELECT x.id, x.nickname, x.first_name, x.last_name, x.seat, x.status, m.joined_at
        FROM tournament_team_members m JOIN accounts x ON x.id = m.account_id WHERE m.team_id = e.team_id
      ) p)
  ) ORDER BY e.registered_at, e.id)
  FROM tournament_entries e
  LEFT JOIN accounts a ON a.id = e.account_id
  LEFT JOIN tournament_teams team ON team.id = e.team_id
  WHERE e.tournament_id = t.id), '[]')`;

// The matches of a tournament `t` with their reports, in the order the bracket shows them.
const matchesSql = `coalesce((
  SELECT json_agg(json_build_object(
    'id', m.id::text, 'round', m.round, 'position', m.position, 'thirdPlace', m.third_place,
    'group', m.group_number, 'homeEntryId', m.home_entry_id::text, 'awayEntryId', m.away_entry_id::text,
    'homeScore', m.home_score, 'awayScore', m.away_score, 'walkover', m.walkover, 'decidedAt', m.decided_at,
    'decidedBy', CASE WHEN d.id IS NULL THEN NULL ELSE json_build_object('id', d.id::text, 'nickname', d.nickname) END,
    'report', (
      SELECT json_build_object(
        'side', r.side, 'homeScore', r.home_score, 'awayScore', r.away_score, 'revision', r.revision,
        'reportedAt', r.reported_at, 'reporter', json_build_object('id', reporter.id::text, 'nickname', reporter.nickname),
        'dispute', CASE WHEN r.disputed_at IS NULL THEN NULL ELSE json_build_object(
          'by', json_build_object('id', disputer.id::text, 'nickname', disputer.nickname),
          'at', r.disputed_at, 'reason', r.dispute_reason) END)
      FROM tournament_match_reports r
      JOIN accounts reporter ON reporter.id = r.reported_by
      LEFT JOIN accounts disputer ON disputer.id = r.disputed_by
      WHERE r.match_id = m.id)
  ) ORDER BY m.round, m.third_place DESC, m.position)
  FROM tournament_matches m LEFT JOIN accounts d ON d.id = m.decided_by
  WHERE m.tournament_id = t.id), '[]')`;

type Brackets = Map<string, Bracket & {
  // The accounts that entered alone, in the order of their registration; empty for a team tournament.
  soloEntries: (TournamentPerson & { id: string; disabled: boolean })[];
}>;

// Everything the bracket shows, for several tournaments with one query: entries with their players, matches with
// their reports and the times of the rounds. The seeding is the leaders' preview until the start.
export async function readBrackets(
  viewer: { id: string }, sources: readonly BracketSource[], canManage: boolean,
): Promise<Brackets> {
  if (sources.length === 0) return new Map();
  const { rows } = await getDatabasePool().query<{
    tournamentId: string; entries: EntryJson[]; matches: MatchJson[]; roundTimes: Partial<Record<RoundKey, string>>;
  }>(
    `SELECT t.id::text AS "tournamentId", ${entriesSql} AS entries, ${matchesSql} AS matches,
       coalesce((SELECT json_object_agg(r.round_key, r.starts_at) FROM tournament_round_times r
                 WHERE r.tournament_id = t.id), '{}') AS "roundTimes"
     FROM tournaments t WHERE t.id = ANY($1::bigint[])`,
    [sources.map((source) => source.id)],
  );
  const loaded = new Map(rows.map((row) => [row.tournamentId, row]));
  return new Map(sources.map(({ id, drawnEntries, started }) => {
    // A tournament deleted since the caller listed it has nothing left to show.
    const { entries, matches, roundTimes } = loaded.get(id) ?? { entries: [], matches: [], roundTimes: {} };
    const competitors: Competitor[] = entries.map((entry) => {
      const members = entry.players.map(({ accountId, nickname, firstName, lastName, seat }) => ({ accountId, nickname, firstName, lastName, seat }));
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
      matches: matches.map(({ decidedAt, report, ...match }): TournamentMatch => ({
        ...match,
        report: report && {
          ...report,
          reportedAt: isoTime(report.reportedAt),
          dispute: report.dispute && { ...report.dispute, at: isoTime(report.dispute.at) },
        },
        decidedAt: decidedAt && isoTime(decidedAt),
      })),
      roundTimes: Object.fromEntries(Object.entries(roundTimes).map(([key, time]) => [key, isoTime(time!)])),
      seeding,
      seedingOutdated: canManage && !started && drawnEntries !== null && !seeding,
      soloEntries: entries.filter((entry) => entry.solo).map(({ id: entryId, players: [player] }) => ({ id: entryId, ...player! })),
    }];
  }));
}

export async function readBracket(
  viewer: { id: string }, tournamentId: string, canManage: boolean, drawnEntries: number | null, started: boolean,
) {
  const brackets = await readBrackets(viewer, [{ id: tournamentId, drawnEntries, started }], canManage);
  return brackets.get(tournamentId)!;
}

// A change only leaders make.
export const lead = <Refusal = never>(
  account: Actor, id: string,
  work: (client: PoolClient, tournament: Locked) => Promise<TournamentRejection | 'saved' | Refusal>,
): Promise<TournamentRejection | 'saved' | Refusal> =>
  canManageTournaments(account) ? changeTournament<Refusal>(id, work) : Promise.resolve('forbidden' as const);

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

type OutdatedRoundTimes = { outdated: VersionConflict<Partial<Record<RoundKey, string>>> };

// Why round times loaded at `version` must not be saved; times that are stored as sent count as saved.
async function outdatedRoundTimes(
  client: PoolClient, id: string, version: number, times: RoundTimes,
): Promise<OutdatedRoundTimes | 'saved' | null> {
  const { rows: [row] } = await client.query<{ version: number; editedAt: Date | null; editedBy: string | null }>(
    `SELECT t.round_times_version AS version, t.round_times_edited_at AS "editedAt", a.nickname AS "editedBy"
     FROM tournaments t LEFT JOIN accounts a ON a.id = t.round_times_edited_by WHERE t.id = $1`, [id],
  );
  if (row!.version === version) return null;
  const { rows } = await client.query<{ key: RoundKey; startsAt: Date }>(
    'SELECT round_key AS key, starts_at AS "startsAt" FROM tournament_round_times WHERE tournament_id = $1', [id],
  );
  const current = Object.fromEntries(rows.map((time) => [time.key, toBerlinLocalInput(time.startsAt)]));
  const same = rows.length === Object.keys(times).length
    && rows.every((time) => times[time.key]?.getTime() === time.startsAt.getTime());
  if (same) return 'saved';
  return { outdated: { version: row!.version, changedBy: row!.editedBy, changedAt: row!.editedAt!.toISOString(), current } };
}

// Replaces the times of all rounds; an empty field means no time. Before the start the rounds that the maximum
// allows can be set.
export const setRoundTimes = async (
  account: Actor, id: string, loadedVersion: unknown, field: (key: RoundKey) => unknown,
): Promise<TournamentRejection | OutdatedRoundTimes | 'saved'> => {
  if (!canManageTournaments(account)) return 'forbidden';
  const version = parseVersion(loadedVersion);
  if (version === null) return 'version-missing';
  return lead<OutdatedRoundTimes>(account, id, async (client, tournament) => {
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
    const outdated = await outdatedRoundTimes(client, id, version, times);
    if (outdated) return outdated;
    const early = roundOutOfOrder(times, tournament.startsAt, keys);
    if (early) return { roundOrder: early };
    await client.query('DELETE FROM tournament_round_times WHERE tournament_id = $1', [id]);
    for (const [key, time] of Object.entries(times)) {
      await client.query(
        'INSERT INTO tournament_round_times (tournament_id, round_key, starts_at) VALUES ($1, $2, $3)', [id, key, time],
      );
    }
    await client.query(
      `UPDATE tournaments SET round_times_version = round_times_version + 1, round_times_edited_at = CURRENT_TIMESTAMP,
         round_times_edited_by = $2 WHERE id = $1`,
      [id, account.id],
    );
    return 'saved';
  });
};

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
  if (reportChangedSince(match, parseVersion(shownRevision))) return 'report-changed';
  const override = { matchId: match.id, homeScore: home!, awayScore: away! };
  await saveTree(client, tournament, await settleTree(client, tournament, id, { override }), account.id);
  return 'saved';
});
