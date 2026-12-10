// Reporting and confirming results: who may do what with a match, and the next step of a player. Free of clock and
// database; the leaders' direct entry is resultProblem in domain/tournament-knockout.
import { correctionProblem } from './tournament-corrections';
import {
  inPlayOrder, isDecided, isForbiddenDraw, matchState, placements, type MatchResult, type Place, type Placement,
  type Side,
} from './tournament-knockout';
import { groupTables, knockoutSize, type Mode } from './tournament-groups';
import type { Competitor, TournamentMatch, TournamentState } from './tournaments';

export const maximumDisputeReasonLength = 200;

type Named = { id: string; nickname: string };

export type MatchReport = {
  // The side that reported; the other one answers.
  side: Side;
  reporter: Named;
  homeScore: number;
  awayScore: number;
  // Changes with every change of the report, so an answer holds only for the one that was shown.
  revision: number;
  reportedAt: string;
  dispute: { by: Named; at: string; reason: string | null } | null;
};

type Reportable = MatchResult & Pick<Place, 'group'> & {
  report: { side: Side; homeScore: number; awayScore: number; revision: number; dispute: object | null } | null;
};

export const otherSide = (side: Side): Side => (side === 'home' ? 'away' : 'home');

// The side of the match the account acts for, or null. Members of a team other than its captain act for none.
export function actingSide(
  match: MatchResult, competitors: readonly Pick<Competitor, 'entryId' | 'actorId'>[], accountId: string,
): Side | null {
  const acts = (entryId: string | null) =>
    competitors.some((competitor) => competitor.entryId === entryId && competitor.actorId === accountId);
  if (acts(match.homeEntryId)) return 'home';
  return acts(match.awayEntryId) ? 'away' : null;
}

export type MatchAction = 'report' | 'change' | 'confirm' | 'dispute' | 'enter' | 'correct';

export function matchActions(
  state: TournamentState, match: Reportable, side: Side | null, canManage: boolean,
): MatchAction[] {
  const current = matchState(match);
  // A played result can be corrected, also after the last match. A walkover follows from who dropped out.
  if (canManage && correctionProblem(state, match, 1, 0) === null) return ['correct'];
  if (state !== 'running' || current === 'waiting' || current === 'done') return [];
  const actions: MatchAction[] = [];
  if (side) {
    if (!match.report) actions.push('report');
    else if (match.report.side === side) actions.push('change');
    // After a dispute only the reporting side can move; otherwise a leader decides.
    else if (current === 'reported') actions.push('confirm', 'dispute');
  }
  if (canManage) actions.push('enter');
  return actions;
}

type PlayerProblem = 'cancelled' | 'not-running' | 'not-your-match' | 'decided' | 'match-waiting';

function playerProblem(state: TournamentState, match: MatchResult, side: Side | null): PlayerProblem | null {
  if (state === 'cancelled') return 'cancelled';
  if (state === 'open' || state === 'closed') return 'not-running';
  if (!side) return 'not-your-match';
  const current = matchState(match);
  if (current === 'done') return 'decided';
  return current === 'waiting' ? 'match-waiting' : null;
}

const hasScore = (report: NonNullable<Reportable['report']>, home: number | null, away: number | null) =>
  report.homeScore === home && report.awayScore === away;

// Whether this is the own report once more, as after a double click: nothing about it changes.
export const isRepeatedReport = (match: Reportable, side: Side | null, home: number | null, away: number | null) =>
  match.report !== null && match.report.side === side && !match.report.dispute && hasScore(match.report, home, away);

// Why this account cannot report this score, or change its report to it. If the other side reported first, its
// report stands and waits for an answer. A dispute ends only with another score.
export function reportProblem(
  state: TournamentState, match: Reportable, side: Side | null, home: number | null, away: number | null,
): PlayerProblem | 'reported-by-other' | 'score' | 'draw' | 'unchanged' | null {
  const problem = playerProblem(state, match, side);
  if (problem) return problem;
  if (match.report && match.report.side !== side) return 'reported-by-other';
  if (home === null || away === null) return 'score';
  if (isForbiddenDraw(match, home, away)) return 'draw';
  return match.report?.dispute && hasScore(match.report, home, away) ? 'unchanged' : null;
}

// Why this account cannot confirm or dispute the report it was shown.
export function answerProblem(
  state: TournamentState, match: Reportable, side: Side | null, shownRevision: number | null,
): PlayerProblem | 'no-report' | 'own-report' | 'report-changed' | 'disputed' | null {
  const problem = playerProblem(state, match, side);
  if (problem) return problem;
  if (!match.report) return 'no-report';
  if (match.report.side === side) return 'own-report';
  if (match.report.revision !== shownRevision) return 'report-changed';
  return match.report.dispute ? 'disputed' : null;
}

// Whether the report differs from the one a leader saw while entering a result; null means they saw none.
export const reportChangedSince = (match: Reportable, shownRevision: number | null) =>
  (match.report?.revision ?? null) !== shownRevision;

export const parseRevision = (value: unknown): number | null =>
  typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;

// The reason of a dispute is optional; `false` means it is too long.
export function parseDisputeReason(value: unknown): string | null | false {
  const reason = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if ([...reason].length > maximumDisputeReasonLength) return false;
  return reason || null;
}

export type NextStep =
  // The match is the player's to act on.
  | { kind: 'report' | 'confirm' | 'change'; match: TournamentMatch }
  // Somebody else has to move.
  | { kind: 'wait-confirmation' | 'disputed' | 'wait-opponent'; match: TournamentMatch }
  // A team member who is not the captain.
  | { kind: 'captain'; match: TournamentMatch }
  | { kind: 'placed'; placement: Placement }
  // Did not get through the group stage.
  | { kind: 'group-placed'; group: number; place: number }
  // All own matches are played, but others still are, or the knockout has not started.
  | { kind: 'wait-table' }
  | { kind: 'wait-knockout' }
  | { kind: 'withdrawn' };

type Played = Omit<Mode, 'thirdPlace'> & {
  matches: readonly TournamentMatch[]; competitors: readonly Competitor[]; entryCount: number;
  knockoutStartedAt: string | null;
};

// What the reading account does next in the tournament, or null if it does not play or there is nothing to say.
export function nextStep(state: TournamentState, tournament: Played, accountId: string): NextStep | null {
  const own = tournament.competitors.find((competitor) => competitor.mine);
  if (!own || tournament.matches.length === 0 || (state !== 'running' && state !== 'finished')) return null;
  if (own.withdrawn) return { kind: 'withdrawn' };
  const open = inPlayOrder(tournament.matches).filter((entry) =>
    !isDecided(entry) && (entry.homeEntryId === own.entryId || entry.awayEntryId === own.entryId));
  // In a group several matches are open at once; a report that waits for an answer comes first.
  const match = open.find((entry) => own.actorId === accountId && matchState(entry) === 'reported'
    && entry.report!.side !== actingSide(entry, tournament.competitors, accountId)) ?? open[0];
  if (!match) return stepAfterLastMatch(state, tournament, own);
  const current = matchState(match);
  if (current === 'waiting') return { kind: 'wait-opponent', match };
  if (own.actorId !== accountId) return { kind: 'captain', match };
  if (current === 'ready') return { kind: 'report', match };
  const reportedByOwn = match.report!.side === actingSide(match, tournament.competitors, accountId);
  if (current === 'reported') return { kind: reportedByOwn ? 'wait-confirmation' : 'confirm', match };
  return { kind: reportedByOwn ? 'change' : 'disputed', match };
}

function stepAfterLastMatch(state: TournamentState, tournament: Played, own: Competitor): NextStep | null {
  const table = () => groupTables(tournament.competitors, tournament.matches)
    .find((entry) => entry.group === own.group)?.rows.find((row) => row.entryId === own.entryId);
  if (tournament.format === 'round_robin') {
    const row = table();
    if (state !== 'finished' || !row) return { kind: 'wait-table' };
    return { kind: 'placed', placement: { from: row.place, to: row.place } };
  }
  const knockout = tournament.matches.filter((match) => match.group == null);
  if (tournament.format === 'groups') {
    if (!tournament.knockoutStartedAt) return { kind: 'wait-knockout' };
    const through = knockout.some((match) => match.homeEntryId === own.entryId || match.awayEntryId === own.entryId);
    const row = table();
    if (!through) return row ? { kind: 'group-placed', group: own.group!, place: row.place } : null;
  }
  const placement = placements(knockout, knockoutSize(tournament, tournament.entryCount)).get(own.entryId);
  return placement ? { kind: 'placed', placement } : null;
}

// The disputed matches, which only a leader can decide, in the order they are played.
export const waitingForLeaders = <T extends Place & Reportable>(matches: readonly T[]): T[] =>
  inPlayOrder(matches).filter((match) => matchState(match) === 'disputed');
