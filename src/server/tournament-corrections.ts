// Correcting results and letting entries drop out. All of it is the leaders' and runs through changeTournament, which
// locks the tournament and commits everything at once; the rules are in domain/tournament-corrections.
import 'server-only';
import type { PoolClient } from 'pg';
import { isEntityId } from '@/domain/entity-id';
import {
  correctionProblem, dependentsOf, dropOutProblem, reinstateProblem, wereShown,
} from '@/domain/tournament-corrections';
import { parseScore } from '@/domain/tournament-knockout';
import { recordAdminEvent } from './admin-events';
import { lead, loadMatch, loadMatches, saveTree, settleTree, shownIds } from './tournament-bracket';
import { withdrawnInGroupsSql, type TournamentRejection } from './tournament-change';

type Actor = Parameters<typeof lead>[0];
type Result = Promise<TournamentRejection | 'saved'>;

// `shown` are the dependent matches the leader was told about; if more are affected by now, nothing changes.
export const correctResult = (
  account: Actor, id: string, matchId: unknown, homeScore: unknown, awayScore: unknown, shown: unknown,
): Result => lead(account, id, async (client, tournament) => {
  const match = await loadMatch(client, id, matchId);
  if (!match) return 'match-gone';
  const [home, away] = [parseScore(homeScore), parseScore(awayScore)];
  const problem = correctionProblem(tournament.state, match, home, away);
  if (problem) return problem;
  if (match.homeScore === home && match.awayScore === away) return 'saved';
  const override = { matchId: match.id, homeScore: home!, awayScore: away! };
  const settled = await settleTree(client, tournament, id, { override });
  if (!wereShown(dependentsOf(settled, match.id), shownIds(shown))) return 'dependents-changed';
  await saveTree(client, tournament, settled, account.id);
  await recordAdminEvent(client, account, {
    action: 'tournament.result-corrected', target: { id, name: tournament.title },
    details: { matchId: match.id, from: `${match.homeScore}:${match.awayScore}`, to: `${home}:${away}` },
  });
  return 'saved';
});

async function loadEntry(client: PoolClient, tournamentId: string, entryId: unknown) {
  if (!isEntityId(entryId)) return null;
  const { rows: [entry] } = await client.query<{ entryId: string; name: string; withdrawn: boolean; withdrawnInGroups: boolean }>(
    `SELECT e.id::text AS "entryId", coalesce(a.nickname, team.name) AS name, e.withdrawn_at IS NOT NULL AS withdrawn,
       ${withdrawnInGroupsSql('e', 't')} AS "withdrawnInGroups"
     FROM tournament_entries e JOIN tournaments t ON t.id = e.tournament_id
       LEFT JOIN accounts a ON a.id = e.account_id LEFT JOIN tournament_teams team ON team.id = e.team_id
     WHERE e.tournament_id = $1 AND e.id = $2`,
    [tournamentId, entryId],
  );
  return entry ?? null;
}

// Played results stay, so nothing is lost but an open report.
export const dropOut = (account: Actor, id: string, entryId: unknown): Result =>
  lead(account, id, async (client, tournament) => {
    // A leaderboard has no matches that others could win without playing.
    if (tournament.format === 'leaderboard') return 'wrong-kind';
    const entry = await loadEntry(client, id, entryId);
    if (!entry) return 'entry-gone';
    const problem = dropOutProblem(tournament.state, entry, await loadMatches(client, id));
    if (problem) return problem;
    await client.query(
      'UPDATE tournament_entries SET withdrawn_by = $2, withdrawn_at = $3 WHERE id = $1',
      [entry.entryId, account.id, tournament.now],
    );
    await saveTree(client, tournament, await settleTree(client, tournament, id), account.id);
    await recordAdminEvent(client, account, {
      action: 'tournament.entry-dropped-out', target: { id, name: tournament.title },
      details: { entry: { id: entry.entryId, name: entry.name } },
    });
    return 'saved';
  });

// Taking a drop-out back works like a correction: walkovers open again, and whatever followed from them is emptied.
export const reinstate = (account: Actor, id: string, entryId: unknown, shown: unknown): Result =>
  lead(account, id, async (client, tournament) => {
    const entry = await loadEntry(client, id, entryId);
    if (!entry) return 'entry-gone';
    const problem = reinstateProblem(tournament.state, entry, tournament.knockoutStartedAt !== null);
    if (problem) return problem;
    const settled = await settleTree(client, tournament, id, { reinstated: entry.entryId });
    if (!wereShown(dependentsOf(settled), shownIds(shown))) return 'dependents-changed';
    await client.query('UPDATE tournament_entries SET withdrawn_by = NULL, withdrawn_at = NULL WHERE id = $1', [entry.entryId]);
    await saveTree(client, tournament, settled, account.id);
    await recordAdminEvent(client, account, {
      action: 'tournament.entry-reinstated', target: { id, name: tournament.title },
      details: { entry: { id: entry.entryId, name: entry.name } },
    });
    return 'saved';
  });
