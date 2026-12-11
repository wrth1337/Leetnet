// The rules of round robins and group stages: matchdays, groups, tables and who reaches the knockout. A round robin is
// one group without a knockout. Free of clock, chance and database.
import type { Texts } from './i18n/texts';
import {
  hasThirdPlaceMatch, isDecided, placementLabel, placements, roundCount, roundKey, roundTimeKeys, seedOrder, winnerOf,
  type MatchResult, type Place, type RoundKey,
} from './tournament-knockout';
import { ranking, type Attempt, type Scoring } from './tournament-leaderboard';
import type { TournamentFormat, TournamentState } from './tournaments';

export const groupCounts = [2, 4, 8] as const;
export const advancingOptions = [{ key: 1, text: 'one' }, { key: 2, text: 'two' }] as const;
export const minimumGroupSize = 3;
export const maximumGroupSize = 8;
export const minimumRoundRobinEntries = 3;
export const maximumRoundRobinEntries = 16;

// What decides how a tournament is played.
export type Mode = {
  format: TournamentFormat;
  // Only a group stage has them.
  groupCount: number | null;
  advancing: number | null;
  thirdPlace: boolean;
};

export const hasGroups = (format: TournamentFormat) => format === 'round_robin' || format === 'groups';

// The fewest and most participants a group stage with this many groups can have.
export const groupStageLimits = (groupCount: number) =>
  ({ minimum: groupCount * minimumGroupSize, maximum: Math.min(64, groupCount * maximumGroupSize) });

// The number of places in the knockout: all entries, or those who come out of the groups.
export const knockoutSize = ({ format, groupCount, advancing }: Omit<Mode, 'thirdPlace'>, entryCount: number) =>
  format === 'groups' ? groupCount! * advancing! : entryCount;

export type MatchTab = 'bracket' | 'table' | 'groups';

// The tab a match is shown on: group matches in the table or the groups, all others in the tree.
export function matchTab(format: TournamentFormat, group: number | null): MatchTab {
  if (group === null) return 'bracket';
  return format === 'round_robin' ? 'table' : 'groups';
}

// With an odd number of entries one of them sits out on every matchday.
export const matchdayCount = (size: number) => (size % 2 === 0 ? size - 1 : size);

export type Fixture = { matchday: number; position: number; home: number; away: number };

// Every pair meets once and nobody plays twice on a matchday (circle method). `home` and `away` count from 0.
export function roundRobinSchedule(size: number): Fixture[] {
  const slots = size % 2 === 0 ? size : size + 1;
  let circle = Array.from({ length: slots }, (_, index) => index);
  const fixtures: Fixture[] = [];
  for (let matchday = 1; matchday < slots; matchday++) {
    let position = 0;
    for (let pair = 0; pair < slots / 2; pair++) {
      let [home, away] = [circle[pair]!, circle[slots - 1 - pair]!];
      // The fixed first place changes sides every matchday.
      if (pair === 0 && matchday % 2 === 0) [home, away] = [away, home];
      // The extra place of an odd number stands for sitting out.
      if (home < size && away < size) fixtures.push({ matchday, position: position++, home, away });
    }
    circle = [circle[0]!, circle[slots - 1]!, ...circle.slice(1, slots - 1)];
  }
  return fixtures;
}

// The group of each seed, counted from 0, in a snake: A B C D D C B A A …
export function groupOfSeed(seed: number, groupCount: number): number {
  const index = (seed - 1) % (groupCount * 2);
  return index < groupCount ? index : groupCount * 2 - 1 - index;
}

// The seeding split into groups.
export function assignGroups<T>(seeding: readonly T[], groupCount: number): T[][] {
  const groups: T[][] = Array.from({ length: groupCount }, () => []);
  seeding.forEach((entry, index) => groups[groupOfSeed(index + 1, groupCount)]!.push(entry));
  return groups;
}

export const groupLetter = (group: number) => String.fromCharCode(64 + group);
export const groupName = (group: number, texts: Texts['tournaments']) => texts.labels.groupName(groupLetter(group));
export const matchdayKey = (matchday: number): RoundKey => `matchday_${matchday}`;

export type Standing = {
  entryId: string;
  place: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  scored: number;
  conceded: number;
  points: number;
  withdrawn: boolean;
};

type Ranked = { entryId: string; seed: number; withdrawn: boolean };

export const scoreDifference = ({ scored, conceded }: Pick<Standing, 'scored' | 'conceded'>) => scored - conceded;

// The table of one group. Whoever dropped out during the groups stands behind all others. Then count points,
// difference, own score, between exactly two their match, and last the seed, so every table is unambiguous.
// A win without playing gives the points but no score.
export function standings(entries: readonly Ranked[], matches: readonly MatchResult[]): Standing[] {
  const rows = new Map(entries.map((entry) => [entry.entryId, {
    ...entry, place: 0, played: 0, won: 0, drawn: 0, lost: 0, scored: 0, conceded: 0, points: 0,
  }]));
  for (const match of matches) {
    if (!isDecided(match) || match.walkover === 'none') continue;
    const home = rows.get(match.homeEntryId ?? '');
    const away = rows.get(match.awayEntryId ?? '');
    if (!home || !away) continue;
    const winner = winnerOf(match);
    for (const [row, own, other] of [
      [home, match.homeScore, match.awayScore], [away, match.awayScore, match.homeScore],
    ] as const) {
      row.played++;
      row.scored += own ?? 0;
      row.conceded += other ?? 0;
      if (!winner) {
        row.drawn++;
        row.points += 1;
      } else if (winner === row.entryId) {
        row.won++;
        row.points += 3;
      } else {
        row.lost++;
      }
    }
  }
  type Row = typeof rows extends Map<string, infer T> ? T : never;
  const compare = (a: Row, b: Row) => Number(a.withdrawn) - Number(b.withdrawn) || b.points - a.points
    || scoreDifference(b) - scoreDifference(a) || b.scored - a.scored;
  const sorted = [...rows.values()].sort((a, b) => compare(a, b) || a.seed - b.seed);
  for (let index = 0; index < sorted.length;) {
    let end = index + 1;
    while (end < sorted.length && compare(sorted[index]!, sorted[end]!) === 0) end++;
    if (end - index === 2) {
      const [first, second] = [sorted[index]!, sorted[index + 1]!];
      const direct = matches.find((match) => [match.homeEntryId, match.awayEntryId].includes(first.entryId)
        && [match.homeEntryId, match.awayEntryId].includes(second.entryId));
      if (direct && winnerOf(direct) === second.entryId) sorted.splice(index, 2, second, first);
    }
    index = end;
  }
  return sorted.map((row, index) => ({ ...row, place: index + 1 }));
}

type GroupEntry = { entryId: string; group: number | null; seed: number | null; withdrawnInGroups: boolean };
type GroupMatch = MatchResult & { group?: number | null };

// The tables of all groups, the first one being group 1.
export function groupTables(
  entries: readonly GroupEntry[], matches: readonly GroupMatch[],
): { group: number; rows: Standing[] }[] {
  const groups = [...new Set(entries.flatMap((entry) => (entry.group === null ? [] : [entry.group])))].sort((a, b) => a - b);
  return groups.map((group) => ({
    group,
    rows: standings(
      entries.filter((entry) => entry.group === group)
        .map((entry) => ({ entryId: entry.entryId, seed: entry.seed ?? 0, withdrawn: entry.withdrawnInGroups })),
      matches.filter((match) => match.group === group),
    ),
  }));
}

export type Qualifier = { group: number; rank: number };

// The first round of the knockout after the groups, from the top. With one per group the groups are the seeds of the
// usual order. With two, the winners of A, C, E, G are in the upper half and their runners-up in the lower one, so two
// of one group can only meet again in the final.
export function groupKnockoutSlots(groupCount: number, advancing: number): { home: Qualifier; away: Qualifier }[] {
  if (advancing === 1) {
    const order = seedOrder(groupCount);
    return Array.from({ length: groupCount / 2 }, (_, position) => ({
      home: { group: order[position * 2]!, rank: 1 }, away: { group: order[position * 2 + 1]!, rank: 1 },
    }));
  }
  const pairs = Array.from({ length: groupCount / 2 }, (_, index) => [index * 2 + 1, index * 2 + 2] as const);
  return [
    ...pairs.map(([odd, even]) => ({ home: { group: odd, rank: 1 }, away: { group: even, rank: 2 } })),
    ...pairs.map(([odd, even]) => ({ home: { group: even, rank: 1 }, away: { group: odd, rank: 2 } })),
  ];
}

// "1st in Group A", for a place of the knockout that the groups have not filled yet.
export const qualifierLabel = ({ group, rank }: Qualifier, texts: Texts['tournaments']) =>
  texts.labels.qualifier(rank, groupName(group, texts));

// Who takes a place of the knockout, or null if too few of the group are left.
export function qualifierEntry(tables: readonly { group: number; rows: Standing[] }[], { group, rank }: Qualifier) {
  const row = tables.find((table) => table.group === group)?.rows[rank - 1];
  return row && !row.withdrawn ? row.entryId : null;
}

// The rounds that can have a time of their own, in the order they are played. The first matchday or the first round of
// a knockout without groups begins with the tournament. Before the start `entryCount` is the maximum.
export function timedRoundKeys(mode: Mode, entryCount: number): RoundKey[] {
  if (mode.format === 'leaderboard') return [];
  if (mode.format === 'knockout') return roundTimeKeys(entryCount, mode.thirdPlace);
  const size = mode.format === 'groups' ? Math.ceil(entryCount / mode.groupCount!) : entryCount;
  const matchdays = Array.from({ length: Math.max(0, matchdayCount(size) - 1) }, (_, index) => matchdayKey(index + 2));
  if (mode.format === 'round_robin') return matchdays;
  const qualified = knockoutSize(mode, entryCount);
  // The knockout begins after the groups, so its first round has a time too.
  const first = roundKey({ round: 1, thirdPlace: false }, roundCount(qualified));
  return [...matchdays, first, ...roundTimeKeys(qualified, hasThirdPlaceMatch(qualified, mode.thirdPlace))];
}

// The final places that are settled, as shown next to a participant: a place in the knockout or the table, or the
// place in the group for whoever did not get through.
export function settledPlaces(
  tournament: Omit<Mode, 'thirdPlace'> & {
    entryCount: number;
    knockoutStartedAt: string | null;
    competitors: readonly GroupEntry[];
    matches: readonly (Place & MatchResult)[];
    // Only a leaderboard needs them.
    scoring?: Scoring | null;
    attempts?: readonly Attempt[];
  },
  state: TournamentState,
  texts: Texts['tournaments'],
): Map<string, string> {
  const labels = new Map<string, string>();
  if (tournament.format === 'leaderboard') {
    if (state === 'finished') {
      const entryIds = tournament.competitors.map((entry) => entry.entryId);
      for (const { entryId, place } of ranking(tournament.scoring!, entryIds, tournament.attempts ?? [])) {
        if (place !== null) labels.set(entryId, texts.labels.place(place));
      }
    }
    return labels;
  }
  const knockout = tournament.matches.filter((match) => match.group == null);
  if (tournament.format === 'round_robin') {
    if (state === 'finished') {
      for (const table of groupTables(tournament.competitors, tournament.matches)) {
        for (const row of table.rows) labels.set(row.entryId, texts.labels.place(row.place));
      }
    }
    return labels;
  }
  if (tournament.format === 'groups') {
    if (!tournament.knockoutStartedAt) return labels;
    const qualified = new Set(knockout.flatMap((match) => [match.homeEntryId, match.awayEntryId]));
    for (const table of groupTables(tournament.competitors, tournament.matches)) {
      for (const row of table.rows) {
        if (!qualified.has(row.entryId)) labels.set(row.entryId, texts.labels.placeInGroup(row.place, groupName(table.group, texts)));
      }
    }
  }
  for (const [entryId, placement] of placements(knockout, knockoutSize(tournament, tournament.entryCount))) {
    labels.set(entryId, placementLabel(placement, texts));
  }
  return labels;
}
