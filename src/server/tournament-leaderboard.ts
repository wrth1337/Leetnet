// Leaderboards: participants report attempts, leaders enter and decide them and close the whole thing. Every change
// runs through changeTournament, which locks the tournament, so two requests never share the last attempt. The rules
// are in domain/tournament-leaderboard.
import 'server-only';
import type { PoolClient } from 'pg';
import { isEntityId } from '@/domain/entity-id';
import {
  attemptProblem, closeProblem, decisionProblem, leaderboardProblem, parseAttempt, reopenProblem, usedAttempts,
  type Attempt, type AttemptStatus,
} from '@/domain/tournament-leaderboard';
import { publishToAll } from './realtime/hub';
import { getDatabasePool } from './database';
import { recordAdminEvent } from './admin-events';
import { lead } from './tournament-bracket';
import { actorSql, changeTournament, isParticipating, type Locked, type TournamentRejection } from './tournament-change';

type Actor = Parameters<typeof lead>[0];
type Result = Promise<TournamentRejection | 'saved'>;

// The attempts of tournaments, the latest first, by tournament.
export async function readAttemptsOf(tournamentIds: readonly string[]): Promise<Map<string, Attempt[]>> {
  if (tournamentIds.length === 0) return new Map();
  const { rows } = await getDatabasePool().query<{
    tournamentId: string; id: string; entryId: string; value: number; status: AttemptStatus; reportedAt: Date;
    reporterId: string; reporter: string; decidedAt: Date | null; deciderId: string | null; decider: string | null;
  }>(
    `SELECT t.tournament_id::text AS "tournamentId", t.id::text AS id, t.entry_id::text AS "entryId", t.value,
       t.status, t.reported_at AS "reportedAt",
       r.id::text AS "reporterId", r.nickname AS reporter, t.decided_at AS "decidedAt", d.id::text AS "deciderId",
       d.nickname AS decider
     FROM tournament_attempts t
     JOIN accounts r ON r.id = t.reported_by
     LEFT JOIN accounts d ON d.id = t.decided_by
     WHERE t.tournament_id = ANY($1::bigint[]) ORDER BY t.reported_at DESC, t.id DESC`,
    [tournamentIds],
  );
  const attempts = new Map<string, Attempt[]>(tournamentIds.map((id) => [id, []]));
  for (const row of rows) {
    attempts.get(row.tournamentId)!.push({
      id: row.id, entryId: row.entryId, value: row.value, status: row.status,
      reportedAt: row.reportedAt.toISOString(),
      reporter: { id: row.reporterId, nickname: row.reporter },
      decidedAt: row.decidedAt?.toISOString() ?? null,
      decidedBy: row.deciderId ? { id: row.deciderId, nickname: row.decider! } : null,
    });
  }
  return attempts;
}

export const readAttempts = async (tournamentId: string): Promise<Attempt[]> =>
  (await readAttemptsOf([tournamentId])).get(tournamentId)!;

async function loadAttempts(client: PoolClient, tournamentId: string) {
  const { rows } = await client.query<{ id: string; entryId: string; status: AttemptStatus }>(
    'SELECT id::text AS id, entry_id::text AS "entryId", status FROM tournament_attempts WHERE tournament_id = $1',
    [tournamentId],
  );
  return rows;
}

// Stores a new attempt, if the entry has one left. The first one starts the leaderboard. An attempt a leader enters is
// valid at once.
async function addAttempt(
  client: PoolClient, tournament: Locked, tournamentId: string, entryId: string, rawValue: unknown,
  reportedBy: string, entered: boolean,
): Result {
  const used = usedAttempts(await loadAttempts(client, tournamentId), entryId);
  const problem = attemptProblem(tournament.state, used, tournament.attemptLimit);
  if (problem) return problem;
  const value = parseAttempt(tournament.scoring!, rawValue);
  if (value === null) return 'attempt-value';
  await client.query(
    `INSERT INTO tournament_attempts
       (tournament_id, entry_id, value, reported_by, reported_at, status, decided_by, decided_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [tournamentId, entryId, value, reportedBy, tournament.now, entered ? 'accepted' : 'open',
      entered ? reportedBy : null, entered ? tournament.now : null],
  );
  await client.query(
    'UPDATE tournaments SET started_at = $2, updated_at = $2 WHERE id = $1 AND started_at IS NULL',
    [tournamentId, tournament.now],
  );
  return 'saved';
}

// The player, or the captain of the team, reports an attempt of their own.
export const reportAttempt = (account: Actor, id: string, value: unknown): Result =>
  changeTournament(id, async (client, tournament) => {
    if (tournament.format !== 'leaderboard') return 'wrong-kind';
    const { rows: [entry] } = await client.query<{ id: string }>(
      `SELECT e.id::text AS id FROM tournament_entries e WHERE e.tournament_id = $1 AND ${actorSql('e.id')} = $2`,
      [id, account.id],
    );
    if (!entry) {
      // A member of a team that takes part is told who reports; everyone else does not take part.
      const { rowCount } = await client.query(
        `SELECT 1 FROM tournament_team_members m JOIN tournament_entries e ON e.team_id = m.team_id
         WHERE m.tournament_id = $1 AND m.account_id = $2`,
        [id, account.id],
      );
      return rowCount && await isParticipating(client, id, account.id) ? 'not-captain' : 'not-registered';
    }
    return addAttempt(client, tournament, id, entry.id, value, account.id, false);
  });

const leadLeaderboard = (
  account: Actor, id: string, work: (client: PoolClient, tournament: Locked) => Result,
): Result => lead(account, id, async (client, tournament) =>
  (tournament.format === 'leaderboard' ? work(client, tournament) : 'wrong-kind'));

export const enterAttempt = (account: Actor, id: string, entryId: unknown, value: unknown): Result =>
  leadLeaderboard(account, id, async (client, tournament) => {
    if (!isEntityId(entryId)) return 'entry-gone';
    const { rowCount } = await client.query(
      'SELECT 1 FROM tournament_entries WHERE tournament_id = $1 AND id = $2', [id, entryId],
    );
    if (!rowCount) return 'entry-gone';
    return addAttempt(client, tournament, id, entryId as string, value, account.id, true);
  });

const decide = (account: Actor, id: string, attemptId: unknown, decision: 'accepted' | 'rejected'): Result =>
  leadLeaderboard(account, id, async (client, tournament) => {
    const attempt = (await loadAttempts(client, id)).find((entry) => entry.id === attemptId);
    if (!attempt) return leaderboardProblem(tournament.state) ?? 'attempt-gone';
    const problem = decisionProblem(tournament.state, attempt.status, decision);
    if (problem) return problem;
    await client.query(
      'UPDATE tournament_attempts SET status = $2, decided_by = $3, decided_at = $4 WHERE id = $1',
      [attempt.id, decision, account.id, tournament.now],
    );
    // Deciding open attempts is the course of the tournament; taking back a valid one corrects a result.
    if (attempt.status === 'accepted') {
      const { rows: [entry] } = await client.query<{ id: string; name: string }>(
        `SELECT e.id::text AS id, coalesce(a.nickname, team.name) AS name FROM tournament_entries e
         LEFT JOIN accounts a ON a.id = e.account_id LEFT JOIN tournament_teams team ON team.id = e.team_id
         WHERE e.id = $1`, [attempt.entryId],
      );
      await recordAdminEvent(client, account, {
        action: 'tournament.attempt-rejected', target: { id, name: tournament.title },
        details: { attemptId: attempt.id, entry: entry! },
      });
    }
    return 'saved';
  });

export const acceptAttempt = (account: Actor, id: string, attemptId: unknown) =>
  decide(account, id, attemptId, 'accepted');
export const rejectAttempt = (account: Actor, id: string, attemptId: unknown) =>
  decide(account, id, attemptId, 'rejected');

// Closing ends the registration and reopening resumes it, so open invitations of teams appear and vanish with it.
async function changeClosing(result: Result): Result {
  const outcome = await result;
  if (outcome === 'saved') publishToAll('notifications:changed', {});
  return outcome;
}

export const closeLeaderboard = (account: Actor, id: string): Result =>
  changeClosing(leadLeaderboard(account, id, async (client, tournament) => {
    const problem = closeProblem(tournament.state, await loadAttempts(client, id));
    if (problem) return problem;
    // One closed without any attempt counts as started too.
    await client.query(
      'UPDATE tournaments SET closed_at = $2, started_at = coalesce(started_at, $2), updated_at = $2 WHERE id = $1',
      [id, tournament.now],
    );
    return 'saved';
  }));

export const reopenLeaderboard = (account: Actor, id: string): Result =>
  changeClosing(leadLeaderboard(account, id, async (client, tournament) => {
    const problem = reopenProblem(tournament.state);
    if (problem) return problem;
    await client.query(
      'UPDATE tournaments SET closed_at = NULL, updated_at = $2 WHERE id = $1', [id, tournament.now],
    );
    return 'saved';
  }));
