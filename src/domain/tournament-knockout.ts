// The rules of knockout tournaments, free of clock, chance and database: random numbers are passed in.
import type { TournamentFormat, TournamentState } from './tournaments';

export const minimumKnockoutEntries = 2;
export const minimumEntriesForThirdPlace = 4;
export const maximumScore = 999;

// The number of places in the first round: the next power of two.
export const bracketSize = (entryCount: number) => 2 ** roundCount(entryCount);
export const roundCount = (entryCount: number) => Math.max(1, Math.ceil(Math.log2(entryCount)));
export const hasThirdPlaceMatch = (entryCount: number, wanted: boolean) =>
  wanted && entryCount >= minimumEntriesForThirdPlace;

// The usual seeding order, in pairs from the top of the bracket: seeds 1 and 2 can only meet in the final.
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const sum = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, sum - seed]);
  }
  return order;
}

export type Side = 'home' | 'away';
// `group` is the number of the group a match belongs to; a match of a knockout has none. In a group `round` is the
// matchday.
export type Place = { round: number; position: number; thirdPlace: boolean; group?: number | null };
export type PlannedMatch = Place & { home: number | null; away: number | null };

const sideOf = (position: number): Side => (position % 2 === 0 ? 'home' : 'away');

// Where the winner of a match goes, or null after the final and the match for third place.
export function winnerSlot({ round, position, thirdPlace }: Place, rounds: number): (Place & { side: Side }) | null {
  if (thirdPlace || round >= rounds) return null;
  return { round: round + 1, position: Math.floor(position / 2), thirdPlace: false, side: sideOf(position) };
}

// Where the loser goes: from a semi-final into the match for third place, if there is one.
export function loserSlot(
  { round, position, thirdPlace }: Place, rounds: number, withThirdPlace: boolean,
): (Place & { side: Side }) | null {
  if (!withThirdPlace || thirdPlace || round !== rounds - 1) return null;
  return { round: rounds, position: 0, thirdPlace: true, side: sideOf(position) };
}

// The matches of a new bracket with the seeds that are known at the start. The top seeds get the byes; a bye is no
// match, so its seed stands in the second round right away.
export function knockoutPlan(entryCount: number, thirdPlace: boolean): PlannedMatch[] {
  const rounds = roundCount(entryCount);
  const size = bracketSize(entryCount);
  const matches: PlannedMatch[] = [];
  for (let round = 1; round <= rounds; round++) {
    for (let position = 0; position < size / 2 ** round; position++) {
      matches.push({ round, position, thirdPlace: false, home: null, away: null });
    }
  }
  const at = (round: number, position: number) =>
    matches.find((match) => match.round === round && match.position === position)!;
  const byes = new Set<PlannedMatch>();
  const order = seedOrder(size);
  for (let position = 0; position < size / 2; position++) {
    const match = at(1, position);
    const [home, away] = [order[position * 2]!, order[position * 2 + 1]!];
    // Only the second of a pair can be missing, as it is always the higher seed.
    if (Math.max(home, away) <= entryCount) {
      Object.assign(match, { home, away });
    } else {
      const next = winnerSlot(match, rounds)!;
      at(next.round, next.position)[next.side] = Math.min(home, away);
      byes.add(match);
    }
  }
  const played = matches.filter((match) => !byes.has(match));
  if (hasThirdPlaceMatch(entryCount, thirdPlace)) {
    played.push({ round: rounds, position: 0, thirdPlace: true, home: null, away: null });
  }
  return played;
}

// The groups before the knockout, matchday by matchday; then round by round and from the top, where the match for third
// place comes before the final.
export const inPlayOrder = <T extends Place>(matches: readonly T[]): T[] => [...matches].sort(
  (a, b) => Number(a.group == null) - Number(b.group == null) || a.round - b.round
    || (a.group ?? 0) - (b.group ?? 0) || Number(b.thirdPlace) - Number(a.thirdPlace) || a.position - b.position,
);

// From the final backwards.
const rounds = [
  { key: 'final', label: 'Finale', into: 'ins Finale' },
  { key: 'semifinal', label: 'Halbfinale', into: 'ins Halbfinale' },
  { key: 'quarterfinal', label: 'Viertelfinale', into: 'ins Viertelfinale' },
  { key: 'round_of_16', label: 'Achtelfinale', into: 'ins Achtelfinale' },
  { key: 'round_of_32', label: 'Runde der 32', into: 'in die Runde der 32' },
  { key: 'round_of_64', label: 'Runde der 64', into: 'in die Runde der 64' },
] as const;
const thirdPlaceRound = { key: 'third_place', label: 'Spiel um Platz 3' } as const;

export type RoundKey = (typeof rounds)[number]['key'] | typeof thirdPlaceRound.key | `matchday_${number}`;

const roundOf = (round: number, total: number) => rounds[total - round]!;
export const roundKey = (place: Pick<Place, 'round' | 'thirdPlace'>, total: number): RoundKey =>
  place.thirdPlace ? thirdPlaceRound.key : roundOf(place.round, total).key;
export const roundKeyLabel = (key: RoundKey) => {
  if (key.startsWith('matchday_')) return `${key.slice('matchday_'.length)}. Spieltag`;
  return key === thirdPlaceRound.key ? thirdPlaceRound.label : rounds.find((round) => round.key === key)!.label;
};
// "Sieger ins Finale", or null for the last matches.
export function winnerLeadsTo(place: Place, total: number): string | null {
  const next = winnerSlot(place, total);
  return next && `Sieger ${roundOf(next.round, total).into}`;
}

export type MatchSides = { homeEntryId: string | null; awayEntryId: string | null };
// A win without playing, because somebody dropped out: the side that moves on, or 'none' if nobody is left.
export type Walkover = Side | 'none';
export type MatchResult = MatchSides & {
  homeScore: number | null; awayScore: number | null; walkover: Walkover | null;
};

// Decided by a played score or without playing.
export const isDecided = (match: Pick<MatchResult, 'homeScore' | 'walkover'>) =>
  match.homeScore !== null || match.walkover !== null;

export type MatchState = 'waiting' | 'ready' | 'reported' | 'disputed' | 'done';

// A report, see domain/tournament-results, matters only while the match has no result.
export function matchState(match: MatchResult & { report?: { dispute: object | null } | null }): MatchState {
  if (isDecided(match)) return 'done';
  if (!match.homeEntryId || !match.awayEntryId) return 'waiting';
  if (!match.report) return 'ready';
  return match.report.dispute ? 'disputed' : 'reported';
}

export const matchStateLabels = {
  waiting: { text: 'Wartet', tone: 'neutral' },
  ready: { text: 'Spielbereit', tone: 'success' },
  reported: { text: 'Gemeldet', tone: 'warning' },
  disputed: { text: 'Strittig', tone: 'danger' },
  done: { text: 'Beendet', tone: 'neutral' },
} as const;

export function winnerOf(match: MatchResult): string | null {
  if (match.walkover === 'none') return null;
  if (match.walkover) return match.walkover === 'home' ? match.homeEntryId : match.awayEntryId;
  if (match.homeScore === null || match.awayScore === null) return null;
  // A drawn group match has no winner.
  if (match.homeScore === match.awayScore) return null;
  return match.homeScore > match.awayScore ? match.homeEntryId : match.awayEntryId;
}

export function loserOf(match: MatchResult): string | null {
  const winner = winnerOf(match);
  return winner && (winner === match.homeEntryId ? match.awayEntryId : match.homeEntryId);
}

export function parseScore(value: unknown): number | null {
  return typeof value === 'string' && /^\d{1,3}$/.test(value.trim()) ? Number(value) : null;
}

// Why a leader cannot enter this result, or null if they can, also over a report. A valid result is changed by a
// correction, see domain/tournament-corrections.
export function resultProblem(
  state: TournamentState, match: MatchResult & Pick<Place, 'group'>, home: number | null, away: number | null,
): 'cancelled' | 'not-running' | 'decided' | 'match-waiting' | 'score' | 'draw' | null {
  if (state === 'cancelled') return 'cancelled';
  if (state === 'open' || state === 'closed') return 'not-running';
  const current = matchState(match);
  if (current === 'done') return 'decided';
  if (current === 'waiting') return 'match-waiting';
  if (home === null || away === null) return 'score';
  return isForbiddenDraw(match, home, away) ? 'draw' : null;
}

// Only a group match may end in a draw.
export const isForbiddenDraw = (match: Pick<Place, 'group'>, home: number, away: number) =>
  match.group == null && home === away;

export type Placement = { from: number; to: number };

// The places that are settled in a knockout; `matches` are only its own. Whoever is still in the tournament has none yet. Those who go out in the same round
// share their places; with byes the span ends at the number of entries.
export function placements(
  matches: readonly (Place & MatchResult)[], entryCount: number,
): Map<string, Placement> {
  const total = roundCount(entryCount);
  const withThirdPlace = matches.some((match) => match.thirdPlace);
  const settled = new Map<string, Placement>();
  const place = (entryId: string | null, from: number, to = from) => {
    if (entryId) settled.set(entryId, { from, to });
  };
  for (const match of matches) {
    const winner = winnerOf(match);
    if (!winner) continue;
    const loser = loserOf(match);
    if (match.thirdPlace) {
      place(winner, 3);
      place(loser, 4);
    } else if (match.round === total) {
      place(winner, 1);
      place(loser, 2);
    } else if (!loserSlot(match, total, withThirdPlace)) {
      const ahead = 2 ** (total - match.round);
      place(loser, ahead + 1, Math.min(ahead * 2, entryCount));
    }
  }
  return settled;
}

export const placementLabel = ({ from, to }: Placement) => (from === to ? `${from}. Platz` : `${from}.–${to}. Platz`);

// A shuffle; `random(n)` returns a whole number from 0 to n - 1.
export function drawSeeding(entryIds: readonly string[], random: (maximum: number) => number): string[] {
  const order = [...entryIds];
  for (let index = order.length - 1; index > 0; index--) {
    const other = random(index + 1);
    [order[index], order[other]] = [order[other]!, order[index]!];
  }
  return order;
}

// The entries in the order of their seeds, or null if there is no draw or the entries changed since.
export function currentSeeding(
  entries: readonly { id: string; seed: number | null }[], drawnEntries: number | null,
): string[] | null {
  if (drawnEntries !== entries.length || entries.some((entry) => entry.seed === null)) return null;
  return [...entries].sort((a, b) => a.seed! - b.seed!).map((entry) => entry.id);
}

export const sameOrder = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, index) => id === b[index]);

// The order with one entry moved up or down by one seed, or null if it cannot move that way.
export function moveSeed(order: readonly string[], entryId: string, direction: 'up' | 'down'): string[] | null {
  const from = order.indexOf(entryId);
  const to = from + (direction === 'up' ? -1 : 1);
  if (from < 0 || to < 0 || to >= order.length) return null;
  const moved = [...order];
  [moved[from], moved[to]] = [moved[to]!, moved[from]!];
  return moved;
}

type DrawProblem = 'wrong-kind' | 'cancelled' | 'started' | 'still-open' | 'too-few' | 'too-few-round-robin' | { groupsNeed: number };
type DrawMode = { format: TournamentFormat; groupCount: number | null };
const knockoutMode: DrawMode = { format: 'knockout', groupCount: null };

// Drawing needs a closed registration and enough entries: two for a knockout, three for a round robin or for each group.
export function drawProblem(
  state: TournamentState, entryCount: number, { format, groupCount }: DrawMode = knockoutMode,
): DrawProblem | null {
  // A leaderboard has no draw.
  if (format === 'leaderboard') return 'wrong-kind';
  if (state === 'cancelled') return 'cancelled';
  if (state === 'running' || state === 'finished') return 'started';
  if (state === 'open') return 'still-open';
  if (format === 'groups') return entryCount < groupCount! * 3 ? { groupsNeed: groupCount! } : null;
  if (format === 'round_robin') return entryCount < 3 ? 'too-few-round-robin' : null;
  return entryCount < minimumKnockoutEntries ? 'too-few' : null;
}

// Starting, like moving a seed, holds only for the seeding that was shown.
export function startProblem(
  state: TournamentState, entryCount: number, seeding: readonly string[] | null, shown: readonly string[],
  mode: DrawMode = knockoutMode,
): DrawProblem | 'not-drawn' | 'seeding-changed' | null {
  const problem = drawProblem(state, entryCount, mode);
  if (problem) return problem;
  if (!seeding) return 'not-drawn';
  return sameOrder(seeding, shown) ? null : 'seeding-changed';
}

// The rounds that can have a time of their own, in the order they are played. The first round begins with the
// tournament. Before the start `entryCount` is the maximum of the tournament, afterwards the number that takes part.
export function roundTimeKeys(entryCount: number, thirdPlace: boolean): RoundKey[] {
  const total = roundCount(entryCount);
  const keys = Array.from({ length: total - 1 }, (_, index) => roundOf(index + 2, total).key as RoundKey);
  if (hasThirdPlaceMatch(entryCount, thirdPlace)) keys.splice(-1, 0, thirdPlaceRound.key);
  return keys;
}

export type RoundTimes = Partial<Record<RoundKey, Date>>;

// A round never begins before an earlier one or before the tournament; the match for third place never before the
// semi-finals. Returns the first round that does.
export function roundOutOfOrder(times: RoundTimes, startsAt: Date, keys: readonly RoundKey[]): RoundKey | null {
  let earliest = startsAt;
  let semifinal = startsAt;
  for (const key of keys) {
    const time = times[key];
    if (!time || key === thirdPlaceRound.key) continue;
    if (time < earliest) return key;
    earliest = time;
    // The semi-finals, or the latest round before them that has a time.
    if (key !== 'final') semifinal = time;
  }
  const third = keys.includes(thirdPlaceRound.key) ? times.third_place : undefined;
  return third && third < semifinal ? thirdPlaceRound.key : null;
}
