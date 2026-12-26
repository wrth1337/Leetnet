// Reporting a result and answering it, by whoever acts for one side of a match. Like every change of a tournament it
// runs through changeTournament, so of two reports at once the second one finds the first. The rules are in
// domain/tournament-results.
import 'server-only';
import type { PoolClient } from 'pg';
import { parseVersion } from '@/domain/edit-version';
import { parseScore, type Side } from '@/domain/tournament-knockout';
import {
  answerProblem, isRepeatedReport, otherSide, parseDisputeReason, reportProblem,
} from '@/domain/tournament-results';
import { loadMatch, saveTree, settleTree, type StoredMatch } from './tournament-bracket';
import { changeTournament, type Locked, type TournamentRejection } from './tournament-change';

type Actor = { id: string };
type Result = Promise<TournamentRejection | 'saved'>;

const actorOf = (match: StoredMatch, side: Side) => (side === 'home' ? match.homeActorId : match.awayActorId);

// A change of one match by an account; `side` is the one it acts for, or null.
const changeMatch = (
  account: Actor, id: string, matchId: unknown,
  work: (client: PoolClient, tournament: Locked, match: StoredMatch, side: Side | null) => Result,
): Result => changeTournament(id, async (client, tournament) => {
  const match = await loadMatch(client, id, matchId);
  if (!match) return 'match-gone';
  const side = (['home', 'away'] as const).find((entry) => actorOf(match, entry) === account.id) ?? null;
  return work(client, tournament, match, side);
});

// Reports a score or changes the own report. A change is a new report: a dispute is over and it is unread again.
export const reportResult = (
  account: Actor, id: string, matchId: unknown, homeScore: unknown, awayScore: unknown,
): Result => changeMatch(account, id, matchId, async (client, tournament, match, side) => {
  const [home, away] = [parseScore(homeScore), parseScore(awayScore)];
  const problem = reportProblem(tournament.state, match, side, home, away);
  if (problem) return problem;
  if (isRepeatedReport(match, side, home, away)) return 'saved';
  await client.query(
    `INSERT INTO tournament_match_reports (match_id, side, reported_by, home_score, away_score, reported_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (match_id) DO UPDATE SET
       reported_by = EXCLUDED.reported_by, home_score = EXCLUDED.home_score, away_score = EXCLUDED.away_score,
       reported_at = EXCLUDED.reported_at, revision = tournament_match_reports.revision + 1,
       disputed_by = NULL, disputed_at = NULL, dispute_reason = NULL, read_by = NULL, read_at = NULL`,
    [match.id, side, account.id, home, away, tournament.now],
  );
  tournament.notify(actorOf(match, otherSide(side!))!);
  return 'saved';
});

// With the confirmation the reported score is the result.
export const confirmResult = (account: Actor, id: string, matchId: unknown, revision: unknown): Result =>
  changeMatch(account, id, matchId, async (client, tournament, match, side) => {
    const problem = answerProblem(tournament.state, match, side, parseVersion(revision));
    if (problem) return problem;
    const { homeScore, awayScore } = match.report!;
    const override = { matchId: match.id, homeScore, awayScore, keepsReport: true };
    await saveTree(client, tournament, await settleTree(client, tournament, id, { override }), account.id);
    tournament.notify(account.id);
    return 'saved';
  });

export const disputeResult = (
  account: Actor, id: string, matchId: unknown, revision: unknown, reason: unknown,
): Result => changeMatch(account, id, matchId, async (client, tournament, match, side) => {
  const problem = answerProblem(tournament.state, match, side, parseVersion(revision));
  if (problem) return problem;
  const text = parseDisputeReason(reason);
  if (text === false) return 'reason';
  await client.query(
    'UPDATE tournament_match_reports SET disputed_by = $2, disputed_at = $3, dispute_reason = $4 WHERE match_id = $1',
    [match.id, account.id, tournament.now, text],
  );
  tournament.notify(account.id);
  return 'saved';
});
