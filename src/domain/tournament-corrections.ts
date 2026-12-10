// Correcting results and dropping out. Walkovers, tables and the knockout tree are derived again from the played scores
// and from who dropped out, so every change of either goes through `settleTournament`. Free of clock and database.
import {
  groupKnockoutSlots, groupTables, knockoutSize, qualifierEntry, type Mode,
} from './tournament-groups';
import {
  inPlayOrder, isDecided, isForbiddenDraw, loserOf, loserSlot, matchState, roundCount, winnerOf, winnerSlot,
  type MatchResult, type MatchSides, type Place, type Side,
} from './tournament-knockout';
import type { TournamentState } from './tournaments';

export type SettleableMatch = Place & MatchResult & { id: string; report: object | null };

// A score that becomes the result of one match. A confirmed report stays with its result, any other is dropped.
export type Override = { matchId: string; homeScore: number; awayScore: number; keepsReport?: boolean };

export type SettledMatch<T extends SettleableMatch> = {
  // As stored before.
  match: T;
  next: MatchResult;
  // Opponents or result differ.
  changed: boolean;
  dropsReport: boolean;
  // Decided now, and differently than before.
  newDecision: boolean;
};

const slotKey = ({ round, position, thirdPlace }: Place, side: Side) => `${round}-${position}-${thirdPlace}-${side}`;

const unplayed = (sides: MatchSides): MatchResult => ({ ...sides, homeScore: null, awayScore: null, walkover: null });

// One match with its new opponents and result, compared with what is stored.
function settledMatch<T extends SettleableMatch>(
  match: T, next: MatchResult, override: Override | undefined,
): SettledMatch<T> {
  const sameSides = next.homeEntryId === match.homeEntryId && next.awayEntryId === match.awayEntryId;
  const sameResult = next.homeScore === match.homeScore && next.awayScore === match.awayScore
    && next.walkover === match.walkover;
  const overridden = override?.matchId === match.id;
  return {
    match,
    next,
    changed: !sameSides || !sameResult,
    dropsReport: match.report !== null
      && (!sameSides || next.walkover !== null || (overridden && !override.keepsReport)),
    newDecision: (!sameResult || !sameSides) && isDecided(next),
  };
}

// Group matches do not depend on each other: what was played stays, and whoever dropped out loses the rest without
// playing. A match of two who dropped out counts for neither.
export function settleGroups<T extends SettleableMatch>(
  matches: readonly T[], withdrawn: ReadonlySet<string>, override?: Override,
): SettledMatch<T>[] {
  return inPlayOrder(matches).map((match) => {
    const open = unplayed({ homeEntryId: match.homeEntryId, awayEntryId: match.awayEntryId });
    let next = open;
    if (override?.matchId === match.id) {
      next = { ...open, homeScore: override.homeScore, awayScore: override.awayScore };
    } else if (match.homeScore !== null) {
      next = { ...open, homeScore: match.homeScore, awayScore: match.awayScore };
    } else {
      const [home, away] = [!withdrawn.has(match.homeEntryId!), !withdrawn.has(match.awayEntryId!)];
      if (!home || !away) next = { ...open, walkover: home ? 'home' : away ? 'away' : 'none' };
    }
    return settledMatch(match, next, override);
  });
}

// What every match of a knockout looks like with the given results and drop-outs, in the order they are played.
// `firstRound` replaces the opponents of places that no earlier match fills, as after a changed group table.
export function settleKnockout<T extends SettleableMatch>(
  matches: readonly T[], entryCount: number, withdrawn: ReadonlySet<string>, override?: Override,
  firstRound?: ReadonlyMap<string, MatchSides>,
): SettledMatch<T>[] {
  const total = roundCount(entryCount);
  const withThirdPlace = matches.some((match) => match.thirdPlace);
  // The places that are filled by an earlier match. All others keep their entry: the first round and byes.
  const feeders = new Map<string, { id: string; pick: typeof winnerOf }>();
  for (const match of matches) {
    for (const [slot, pick] of [
      [winnerSlot(match, total), winnerOf], [loserSlot(match, total, withThirdPlace), loserOf],
    ] as const) {
      if (slot) feeders.set(slotKey(slot, slot.side), { id: match.id, pick });
    }
  }
  const results = new Map<string, MatchResult>();
  const present = (entryId: string | null) => entryId !== null && !withdrawn.has(entryId);
  // A walkover stands while whoever was missing still is. If its winner drops out too, it stands only if they have
  // played since; otherwise nobody moves on from it.
  const walkoverStands = (match: T) => {
    if (!match.walkover) return false;
    const stillMissing = (['home', 'away'] as const).every((side) =>
      match.walkover === side || !present(side === 'home' ? match.homeEntryId : match.awayEntryId));
    const winner = winnerOf(match);
    return stillMissing && (winner === null || present(winner) || matches.some((later) =>
      later.homeScore !== null && later.round > match.round
      && (later.homeEntryId === winner || later.awayEntryId === winner)));
  };

  return inPlayOrder(matches).map((match) => {
    const place = (side: Side) => {
      const given = firstRound?.get(match.id) ?? match;
      const stored = side === 'home' ? given.homeEntryId : given.awayEntryId;
      const feeder = feeders.get(slotKey(match, side));
      if (!feeder) return { entryId: stored, pending: false };
      const from = results.get(feeder.id)!;
      // Without an entry and not pending, nobody will ever come.
      return { entryId: feeder.pick(from), pending: !isDecided(from) };
    };
    const [home, away] = [place('home'), place('away')];
    const sides = { homeEntryId: home.entryId, awayEntryId: away.entryId };
    const sameSides = sides.homeEntryId === match.homeEntryId && sides.awayEntryId === match.awayEntryId;
    const open = unplayed(sides);
    const overridden = override?.matchId === match.id;

    let next = open;
    if (overridden) {
      next = { ...open, homeScore: override.homeScore, awayScore: override.awayScore };
    } else if (match.homeScore !== null && sameSides) {
      // What was played stays, also if one of the two dropped out since.
      next = { ...open, homeScore: match.homeScore, awayScore: match.awayScore };
    } else if (sameSides && !home.pending && !away.pending && walkoverStands(match)) {
      next = { ...open, walkover: match.walkover };
    } else if (!home.pending && !away.pending) {
      const [homePresent, awayPresent] = [present(home.entryId), present(away.entryId)];
      if (!homePresent || !awayPresent) {
        next = { ...open, walkover: homePresent ? 'home' : awayPresent ? 'away' : 'none' };
      }
    }
    results.set(match.id, next);
    return settledMatch(match, next, override);
  });
}

export type Course = Mode & {
  entryCount: number;
  entries: readonly {
    entryId: string; group: number | null; seed: number | null; withdrawn: boolean;
    // Dropped out before the knockout of a group stage started; only that counts for the tables.
    withdrawnInGroups: boolean;
  }[];
};

// Every match of a tournament as it follows from the results and drop-outs. After the start of the knockout the tables
// decide who stands in its first round, so a correction in a group can change the tree.
export function settleTournament<T extends SettleableMatch>(
  course: Course, matches: readonly T[], override?: Override,
): SettledMatch<T>[] {
  const withdrawn = new Set(course.entries.filter((entry) => entry.withdrawn).map((entry) => entry.entryId));
  if (course.format === 'knockout') return settleKnockout(matches, course.entryCount, withdrawn, override);
  const inGroups = new Set(course.entries.filter((entry) => entry.withdrawnInGroups).map((entry) => entry.entryId));
  const groups = settleGroups(matches.filter((match) => match.group != null), inGroups, override);
  const knockout = matches.filter((match) => match.group == null);
  if (knockout.length === 0) return groups;
  const tables = groupTables(course.entries, groups.map(({ match, next }) => ({ ...next, group: match.group })));
  const slots = groupKnockoutSlots(course.groupCount!, course.advancing!);
  const firstRound = new Map(knockout.filter((match) => match.round === 1 && !match.thirdPlace).map((match) => {
    const slot = slots[match.position]!;
    return [match.id, { homeEntryId: qualifierEntry(tables, slot.home), awayEntryId: qualifierEntry(tables, slot.away) }];
  }));
  return [
    ...groups,
    ...settleKnockout(knockout, knockoutSize(course, course.entryCount), withdrawn, override, firstRound),
  ];
}

// The other matches that lose a report or a result by this, which a leader has to be told before.
export const dependentsOf = <T extends SettleableMatch>(
  settled: readonly SettledMatch<T>[], targetId?: string,
): SettledMatch<T>[] => settled.filter(({ match, changed, dropsReport }) =>
  match.id !== targetId && (match.report !== null || isDecided(match)) && (changed || dropsReport));

// Whether everything that is affected now was part of the list that was shown.
export const wereShown = (affected: readonly { match: { id: string } }[], shown: readonly string[]) =>
  affected.every(({ match }) => shown.includes(match.id));

type CourseProblem = 'cancelled' | 'not-running';

function courseProblem(state: TournamentState): CourseProblem | null {
  if (state === 'cancelled') return 'cancelled';
  return state === 'open' || state === 'closed' ? 'not-running' : null;
}

// Why a leader cannot change the result of this match to this score.
export function correctionProblem(
  state: TournamentState, match: MatchResult & Pick<Place, 'group'>, home: number | null, away: number | null,
): CourseProblem | 'not-decided' | 'walkover' | 'score' | 'draw' | null {
  const problem = courseProblem(state);
  if (problem) return problem;
  if (matchState(match) !== 'done') return 'not-decided';
  if (match.walkover) return 'walkover';
  if (home === null || away === null) return 'score';
  return isForbiddenDraw(match, home, away) ? 'draw' : null;
}

// After the last match only whoever won the final or the match for third place without playing can still drop out,
// as when neither finalist turns up.
export function dropOutProblem(
  state: TournamentState, entry: { entryId: string; withdrawn: boolean }, matches: readonly (Place & MatchResult)[],
): CourseProblem | 'finished' | 'withdrawn' | null {
  const problem = courseProblem(state);
  if (problem) return problem;
  if (entry.withdrawn) return 'withdrawn';
  if (state !== 'finished') return null;
  const knockout = matches.filter((match) => match.group == null);
  const lastRound = Math.max(...knockout.map((match) => match.round));
  return knockout.some((match) =>
    match.round === lastRound && match.walkover !== null && winnerOf(match) === entry.entryId) ? null : 'finished';
}

// Also after the last match: whoever comes back may have a match to play again.
// Once the knockout of a group stage has started, the tables stand: a drop-out from before cannot be taken back.
export function reinstateProblem(
  state: TournamentState, entry: { withdrawn: boolean; withdrawnInGroups?: boolean }, knockoutStarted = false,
): CourseProblem | 'not-withdrawn' | 'group-closed' | null {
  const problem = courseProblem(state);
  if (problem) return problem;
  if (!entry.withdrawn) return 'not-withdrawn';
  return knockoutStarted && entry.withdrawnInGroups ? 'group-closed' : null;
}

// Why the knockout of a group stage cannot start: it needs a result for every group match.
export function knockoutStartProblem(
  state: TournamentState, tournament: { format: Mode['format']; knockoutStartedAt: string | null },
  matches: readonly (MatchResult & Pick<Place, 'group'>)[],
): CourseProblem | 'knockout-started' | 'groups-open' | null {
  if (state === 'cancelled') return 'cancelled';
  if (tournament.knockoutStartedAt) return 'knockout-started';
  if (state !== 'running' || tournament.format !== 'groups') return 'not-running';
  return matches.some((match) => !isDecided(match)) ? 'groups-open' : null;
}
