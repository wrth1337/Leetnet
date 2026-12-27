// The one way to change a tournament or its teams. Every change locks its tournament, so the rules are checked against
// what is stored at that moment, also when two requests want the last place. After the commit every open tournament
// view loads again.
import 'server-only';
import type { PoolClient } from 'pg';
import { isEntityId } from '@/domain/entity-id';
import type { RoundKey } from '@/domain/tournament-knockout';
import type { Scoring } from '@/domain/tournament-leaderboard';
import {
  registrationState, tournamentState, type EntryKind, type TournamentFormat, type TournamentInputProblem, type TournamentState,
} from '@/domain/tournaments';
import { inTransaction } from './database';
import { publishToAccount, publishToAll } from './realtime/hub';

export type TournamentRejection =
  | 'forbidden' | 'not-found' | 'cancelled' | 'closed' | 'full' | 'already' | 'not-registered' | 'unknown-account'
  | 'wrong-kind' | 'kind-locked' | 'team-name' | 'name-taken' | 'team-gone' | 'team-full' | 'invite-only'
  | 'not-captain' | 'is-captain' | 'not-member' | 'already-invited' | 'no-slot' | 'invitation-gone'
  | 'started' | 'finished' | 'still-open' | 'too-few' | 'not-drawn' | 'seeding-changed' | 'settings-locked'
  | 'not-running' | 'match-gone' | 'match-waiting' | 'decided' | 'score' | 'draw' | 'round-time'
  | 'dependents-changed' | 'not-decided' | 'walkover' | 'withdrawn' | 'not-withdrawn' | 'entry-gone'
  | 'not-your-match' | 'reported-by-other' | 'no-report' | 'own-report' | 'report-changed' | 'disputed' | 'unchanged' | 'reason'
  | 'too-few-round-robin' | 'groups-open' | 'knockout-started' | 'group-closed'
  | 'attempt-value' | 'attempt-limit' | 'attempt-gone' | 'attempt-decided' | 'attempts-open' | 'not-closed'
  | 'has-attempts' | 'start-locked' | 'version-missing'
  // Fewer entries than this many groups need.
  | { groupsNeed: number }
  | { roundOrder: RoundKey }
  // A new start that would come after the time of this round.
  | { roundBeforeStart: RoundKey }
  | { problem: TournamentInputProblem }
  | { entries: number };

// An invitation counts only while the registration of its tournament is open, as `registrationState` decides it.
export const openRegistrationSql = (tournament: string) =>
  `${tournament}.cancelled_at IS NULL AND CASE WHEN ${tournament}.format = 'leaderboard' THEN ${tournament}.closed_at IS NULL
     ELSE ${tournament}.started_at IS NULL AND ${tournament}.registration_closes_at > CURRENT_TIMESTAMP END`;

// Whether a started tournament has no match left without a result. A group stage also needs its knockout, and a
// leaderboard has no matches: a leader closes it.
export const finishedSql = (tournament: string) =>
  `(CASE WHEN ${tournament}.format = 'leaderboard' THEN ${tournament}.closed_at IS NOT NULL
     ELSE ${tournament}.started_at IS NOT NULL
       AND (${tournament}.format <> 'groups' OR ${tournament}.knockout_started_at IS NOT NULL) AND NOT EXISTS (
       SELECT 1 FROM tournament_matches open_match
       WHERE open_match.tournament_id = ${tournament}.id AND open_match.decided_at IS NULL) END)`;

// Whether an entry has reported an attempt. From then on only a leader takes it out of a leaderboard.
export async function hasAttempts(client: PoolClient, entry: { accountId: string } | { teamId: string }, tournamentId: string) {
  const [column, value] = 'accountId' in entry ? ['account_id', entry.accountId] : ['team_id', entry.teamId];
  const { rowCount } = await client.query(
    `SELECT 1 FROM tournament_attempts a JOIN tournament_entries e ON e.id = a.entry_id
     WHERE e.tournament_id = $1 AND e.${column} = $2 LIMIT 1`,
    [tournamentId, value],
  );
  return rowCount === 1;
}

// Whether an entry dropped out while the group tables still counted it: before the knockout of its tournament started.
export const withdrawnInGroupsSql = (entry: string, tournament: string) =>
  `(${entry}.withdrawn_at IS NOT NULL
     AND (${tournament}.knockout_started_at IS NULL OR ${entry}.withdrawn_at <= ${tournament}.knockout_started_at))`;

// The account that acts for an entry in its matches: the player, or the captain of the team.
export const actorSql = (entryId: string) =>
  `(SELECT coalesce(actor_entry.account_id, actor_team.captain_id) FROM tournament_entries actor_entry
    LEFT JOIN tournament_teams actor_team ON actor_team.id = actor_entry.team_id WHERE actor_entry.id = ${entryId})`;

// Whom a report asks to answer: whoever acts for the other side now.
export const reportRecipientSql = (match: string, report: string) =>
  actorSql(`CASE ${report}.side WHEN 'home' THEN ${match}.away_entry_id ELSE ${match}.home_entry_id END`);

// A report waits for its recipient while the match is open, nobody disputed it and the tournament goes on.
export const openReportSql = (tournament: string, match: string, report: string) =>
  `${tournament}.cancelled_at IS NULL AND ${match}.decided_at IS NULL AND ${report}.disputed_at IS NULL`;

// No content in the event: every client reloads.
export const tournamentsChanged = () => publishToAll('tournaments:changed', {});

export type Locked = {
  // The moment `state` was decided at; writes use the same one.
  now: Date;
  title: string;
  state: TournamentState;
  // What registration and teams go by; see `registrationState`.
  registration: TournamentState;
  entryCount: number;
  maxParticipants: number | null;
  entryKind: EntryKind;
  // Null in a tournament of single accounts.
  teamSize: number | null;
  substitutes: number | null;
  startsAt: Date;
  // Also set when the tournament was cancelled after its start.
  startedAt: string | null;
  thirdPlace: boolean;
  format: TournamentFormat;
  // Only a group stage has them.
  groupCount: number | null;
  advancing: number | null;
  knockoutStartedAt: string | null;
  // Only a leaderboard has them.
  scoring: Scoring | null;
  attemptLimit: number | null;
  // How many entries the last draw covered.
  drawnEntries: number | null;
  // Accounts whose bell changes with this; they are told after the commit.
  notify: (accountId: string) => void;
};

// Locks one tournament, runs `work` against its current state and announces the change after the commit.
// Whatever `work` returns other than 'saved' means nothing was written.
export async function changeTournament<Refusal = never>(
  id: string, work: (client: PoolClient, tournament: Locked) => Promise<TournamentRejection | 'saved' | Refusal>,
): Promise<TournamentRejection | 'saved' | Refusal> {
  if (!isEntityId(id)) return 'not-found';
  const notified = new Set<string>();
  const result = await inTransaction(async (client) => {
    const { rows: [row] } = await client.query<{
      title: string; registrationClosesAt: Date; cancelledAt: Date | null; maxParticipants: number | null;
      scoring: Scoring | null; attemptLimit: number | null;
      entryKind: EntryKind; teamSize: number | null; substitutes: number | null;
      startsAt: Date; startedAt: Date | null; thirdPlace: boolean; drawnEntries: number | null;
      format: TournamentFormat; groupCount: number | null; advancing: number | null; knockoutStartedAt: Date | null;
    }>(
      `SELECT title, registration_closes_at AS "registrationClosesAt", cancelled_at AS "cancelledAt",
         max_participants AS "maxParticipants", entry_kind AS "entryKind", team_size AS "teamSize", substitutes,
         starts_at AS "startsAt", started_at AS "startedAt", third_place AS "thirdPlace",
         drawn_entries AS "drawnEntries", format, group_count AS "groupCount", advancing,
         knockout_started_at AS "knockoutStartedAt", scoring, attempt_limit AS "attemptLimit"
       FROM tournaments WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!row) return 'not-found' as const;
    // Asked after the lock, so results committed by a concurrent request are included.
    const { rows: [course] } = await client.query<{ finished: boolean }>(
      `SELECT ${finishedSql('t')} AS finished FROM tournaments t WHERE t.id = $1`, [id],
    );
    // Counted after the lock, so entries committed by a concurrent request are included.
    const { rows: [count] } = await client.query<{ entries: number }>(
      'SELECT count(*)::int AS entries FROM tournament_entries WHERE tournament_id = $1', [id],
    );
    const now = new Date();
    const state = tournamentState({
      format: row.format, startsAt: row.startsAt.toISOString(),
      registrationClosesAt: row.registrationClosesAt.toISOString(),
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
      startedAt: row.startedAt?.toISOString() ?? null,
      finished: course!.finished,
    }, now.getTime());
    return work(client, {
      now, title: row.title, state, registration: registrationState(row.format, state), scoring: row.scoring,
      attemptLimit: row.attemptLimit, entryCount: count!.entries, maxParticipants: row.maxParticipants,
      entryKind: row.entryKind, teamSize: row.teamSize, substitutes: row.substitutes,
      startsAt: row.startsAt, startedAt: row.startedAt?.toISOString() ?? null, thirdPlace: row.thirdPlace, drawnEntries: row.drawnEntries,
      format: row.format, groupCount: row.groupCount, advancing: row.advancing,
      knockoutStartedAt: row.knockoutStartedAt?.toISOString() ?? null,
      notify: (accountId) => notified.add(accountId),
    });
  });
  if (result === 'saved') {
    tournamentsChanged();
    for (const accountId of notified) publishToAccount(accountId, 'notifications:changed', {});
  }
  return result;
}

// Whether the account takes part, on its own or in a team.
export async function isParticipating(client: PoolClient, tournamentId: string, accountId: string) {
  const { rows: [row] } = await client.query<{ participating: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM tournament_entries WHERE tournament_id = $1 AND account_id = $2)
         OR EXISTS (SELECT 1 FROM tournament_team_members WHERE tournament_id = $1 AND account_id = $2) AS participating`,
    [tournamentId, accountId],
  );
  return row!.participating;
}

// Shared lock, so the account cannot be disabled until the commit.
export async function isActiveAccount(client: PoolClient, accountId: string) {
  const { rowCount } = await client.query(`SELECT 1 FROM accounts WHERE id = $1 AND status = 'active' FOR SHARE`, [accountId]);
  return rowCount === 1;
}
