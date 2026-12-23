import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textsFor } from '../../src/domain/i18n/texts';
import { screenTournament, type ScreenTournamentSource } from '../../src/domain/screen-tournaments';
import type { Competitor, TournamentMatch } from '../../src/domain/tournaments';

const texts = textsFor('de');
const words = { tournaments: texts.tournaments, ...texts.screen.stages };
const competitors = (count: number, group: (id: number) => number | null = () => null): Competitor[] =>
  Array.from({ length: count }, (_, index) => ({
    entryId: String(index + 1), name: `P${index + 1}`, actorId: String(index + 1), withdrawn: false,
    withdrawnInGroups: false, group: group(index + 1), seed: index + 1, mine: false, members: [],
  }));
const match = (round: number, position: number, extra: Partial<TournamentMatch> = {}): TournamentMatch => ({
  id: `${round}-${position}${extra.thirdPlace ? 't' : ''}`, round, position, thirdPlace: false, group: null,
  homeEntryId: null, awayEntryId: null, homeScore: null, awayScore: null, walkover: null,
  report: null, decidedAt: null, decidedBy: null, ...extra,
});
const played = { homeEntryId: '1', awayEntryId: '2', homeScore: 2, awayScore: 0 };
const source = (extra: Partial<ScreenTournamentSource>): ScreenTournamentSource => ({
  id: '1', title: 'Cup', format: 'knockout', scoring: null, groupCount: null, advancing: null,
  knockoutStartedAt: null, competitors: competitors(8), matches: [], attempts: [], ...extra,
});
// A tree of `size` entries with everything before `current` decided.
const tree = (size: number, current: number) => Array.from({ length: Math.log2(size) }, (_, index) => index + 1)
  .flatMap((round) => Array.from({ length: size / 2 ** round }, (_, position) =>
    match(round, position, round < current ? played : {})));

const boardOf = (extra: Partial<ScreenTournamentSource>) => screenTournament(source(extra), words, 'de')!;

test('A large tree is cut to the round being played.', () => {
  const sixteen = boardOf({ competitors: competitors(32), matches: tree(32, 1) });
  assert.equal(sixteen.stage, 'Runde der 32');
  assert.ok(sixteen.board.kind === 'round' && sixteen.board.matches.length === 16);

  const quarter = boardOf({ competitors: competitors(32), matches: tree(32, 3) });
  assert.ok(quarter.board.kind === 'tree');
  assert.deepEqual(quarter.board.rounds.map((round) => round.matches.length), [4, 2, 1]);
});

test('At the final the semi-finals stay beside it, with the match for third place and byes in their places.', () => {
  const matches = [...tree(8, 3), match(3, 0, { thirdPlace: true })].filter((each) => each.id !== '1-1');
  const final = boardOf({ matches });
  assert.equal(final.stage, 'Finale');
  assert.ok(final.board.kind === 'tree');
  assert.deepEqual(final.board.rounds.map((round) => [round.matches.length, round.thirdPlace?.id ?? null]),
    [[2, null], [1, '3-0t']]);
  assert.deepEqual(final.board.rounds[0]!.matches[0]!.home, { name: 'P1', score: 2, won: true });

  const early = boardOf({ matches: tree(8, 1).filter((each) => each.id !== '1-1') });
  assert.ok(early.board.kind === 'tree');
  assert.equal(early.board.rounds[0]!.matches[1], null);
  assert.equal(early.board.rounds[1]!.matches[0]!.home.name, null);
});

test('Groups show a table each until the knockout starts, cut when there are many.', () => {
  const groups = competitors(32, (id) => (id - 1) % 8 + 1).map((entry) => entry);
  const matches = [match(1, 0, { group: 1, homeEntryId: '9', awayEntryId: '1', homeScore: 3, awayScore: 1 })];
  const running = boardOf({ format: 'groups', groupCount: 8, advancing: 1, competitors: groups, matches });
  assert.equal(running.stage, 'Gruppenphase');
  assert.ok(running.board.kind === 'tables');
  assert.equal(running.board.tables.length, 8);
  assert.deepEqual(running.board.tables[0]!.rows[0], { place: 1, name: 'P9', values: ['1', '+2', '3'] });
  assert.equal(running.board.more, 0);

  const large = boardOf({
    format: 'groups', groupCount: 8, advancing: 1, competitors: competitors(48, (id) => (id - 1) % 8 + 1), matches,
  });
  assert.ok(large.board.kind === 'tables' && large.board.more === 16);
  assert.equal(screenTournament(source({ format: 'round_robin', competitors: competitors(3) }), words, 'de'), null);
});

test('A ranking shows the valid attempts only, in two tables when long.', () => {
  const attempt = (id: number, status: 'accepted' | 'open') => ({
    id: String(id), entryId: String(id), value: id * 10, status, reportedAt: new Date(id * 1000).toISOString(),
    reporter: { id: String(id), nickname: 'x' }, decidedAt: null, decidedBy: null,
  });
  const ranked = boardOf({
    format: 'leaderboard', scoring: 'points', competitors: competitors(20),
    attempts: [...Array.from({ length: 18 }, (_, index) => attempt(index + 1, 'accepted')), attempt(19, 'open')],
  });
  assert.equal(ranked.stage, 'Rangliste');
  assert.ok(ranked.board.kind === 'tables');
  assert.deepEqual(ranked.board.tables.map((table) => table.rows.length), [8, 8]);
  assert.deepEqual([ranked.board.tables[0]!.rows[0]!.name, ranked.board.more], ['P18', 2]);

  const none = boardOf({ format: 'leaderboard', scoring: 'points', attempts: [attempt(1, 'open')] });
  assert.ok(none.board.kind === 'tables' && none.board.tables.length === 0);
});
