import assert from 'node:assert/strict';
import test from 'node:test';
import { textsFor } from '../../src/domain/i18n/texts';
import {
  dependentsOf, knockoutStartProblem, reinstateProblem, settleTournament, type Course, type SettleableMatch,
} from '../../src/domain/tournament-corrections';
import {
  assignGroups, groupKnockoutSlots, groupTables, matchdayCount, qualifierEntry, roundRobinSchedule, settledPlaces,
  standings, timedRoundKeys,
} from '../../src/domain/tournament-groups';
import { drawProblem, knockoutPlan, resultProblem, type Walkover } from '../../src/domain/tournament-knockout';

const entry = (entryId: string, seed: number, withdrawn = false) => ({ entryId, seed, withdrawn });
const match = (home: string, away: string, homeScore: number | null, awayScore: number | null, walkover: Walkover | null = null) =>
  ({ homeEntryId: home, awayEntryId: away, homeScore, awayScore, walkover });
const order = (rows: { entryId: string }[]) => rows.map((row) => row.entryId);

for (const size of [4, 5]) {
  test(`Bei ${size} Teilnehmern trifft jeder jeden genau einmal und spielt je Spieltag höchstens einmal.`, () => {
    const fixtures = roundRobinSchedule(size);
    assert.equal(fixtures.length, size * (size - 1) / 2);
    assert.equal(new Set(fixtures.map(({ home, away }) => [home, away].sort().join('-'))).size, fixtures.length);
    for (let matchday = 1; matchday <= matchdayCount(size); matchday++) {
      const players = fixtures.filter((fixture) => fixture.matchday === matchday).flatMap(({ home, away }) => [home, away]);
      assert.equal(new Set(players).size, players.length);
      // With an odd number exactly one sits out.
      assert.equal(players.length, size - (size % 2));
    }
    assert.equal(Math.max(...fixtures.map((fixture) => fixture.matchday)), matchdayCount(size));
  });
}

test('Die Gruppen werden in Schlangenlinie aus der Setzliste gefüllt.', () => {
  assert.deepEqual(assignGroups([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4), [[1, 8, 9], [2, 7, 10], [3, 6], [4, 5]]);
});

test('Die Tabelle zählt zuerst Punkte: Sieg 3, Unentschieden 1.', () => {
  const rows = standings(
    [entry('a', 1), entry('b', 2), entry('c', 3)],
    [match('a', 'b', 1, 1), match('c', 'a', 1, 0), match('b', 'c', 0, 5)],
  );
  assert.deepEqual(order(rows), ['c', 'a', 'b']);
  assert.deepEqual(rows.map((row) => [row.points, row.won, row.drawn, row.lost]), [[6, 2, 0, 0], [1, 0, 1, 1], [1, 0, 1, 1]]);
});

test('Bei gleichen Punkten zählt die Differenz, dann die Summe der eigenen Spielstände.', () => {
  const entries = [entry('a', 1), entry('b', 2), entry('c', 3), entry('d', 4)];
  assert.deepEqual(order(standings(entries.slice(0, 2).concat(entries.slice(2)), [
    match('a', 'c', 2, 1), match('b', 'd', 5, 1),
  ])).slice(0, 2), ['b', 'a']);
  assert.deepEqual(order(standings(entries, [match('a', 'c', 2, 1), match('b', 'd', 3, 2)])).slice(0, 2), ['b', 'a']);
});

test('Bei genau zwei Gleichen entscheidet der direkte Vergleich vor der Setzliste.', () => {
  const rows = standings(
    [entry('a', 1), entry('b', 2), entry('c', 3), entry('d', 4)],
    // a and b both have one win, difference 0 and the score 3; b won their match.
    [match('b', 'a', 2, 1), match('a', 'c', 2, 1), match('d', 'b', 2, 1)],
  );
  const tied = rows.filter((row) => row.entryId === 'a' || row.entryId === 'b');
  assert.deepEqual(tied.map((row) => [row.points, row.scored - row.conceded, row.scored]), [[3, 0, 3], [3, 0, 3]]);
  assert.deepEqual(order(tied), ['b', 'a']);
});

test('Bei drei Gleichen entscheidet der Platz in der Setzliste.', () => {
  const rows = standings(
    [entry('c', 3), entry('a', 1), entry('b', 2)],
    [match('a', 'b', 1, 0), match('b', 'c', 1, 0), match('c', 'a', 1, 0)],
  );
  assert.deepEqual(order(rows), ['a', 'b', 'c']);
});

test('Ein kampfloser Sieg gibt Punkte ohne Spielstand, zwei Ausgeschiedene bekommen nichts.', () => {
  const rows = standings(
    [entry('a', 1), entry('b', 2), entry('c', 3, true), entry('d', 4, true)],
    [match('a', 'c', null, null, 'home'), match('c', 'd', null, null, 'none'), match('b', 'd', 9, 0)],
  );
  const a = rows.find((row) => row.entryId === 'a')!;
  assert.deepEqual([a.points, a.won, a.scored, a.conceded], [3, 1, 0, 0]);
  assert.deepEqual(rows.filter((row) => row.withdrawn).map((row) => [row.entryId, row.points]), [['c', 0], ['d', 0]]);
});

test('Wer ausgeschieden ist, steht hinter allen anderen, auch mit mehr Punkten.', () => {
  const rows = standings(
    [entry('a', 1, true), entry('b', 2), entry('c', 3)],
    [match('a', 'b', 5, 0), match('a', 'c', 5, 0), match('b', 'c', 1, 0)],
  );
  assert.deepEqual(order(rows), ['b', 'c', 'a']);
});

test('Mit einem Weiterkommenden folgen die Gruppen der K.-o.-Setzordnung.', () => {
  assert.deepEqual(groupKnockoutSlots(4, 1).map(({ home, away }) => [home.group, away.group]), [[1, 4], [2, 3]]);
});

for (const groupCount of [2, 4, 8]) {
  test(`Mit zwei Weiterkommenden aus ${groupCount} Gruppen treffen sich zwei aus einer Gruppe frühestens im Finale.`, () => {
    const slots = groupKnockoutSlots(groupCount, 2);
    assert.equal(slots.length, groupCount);
    const half = (pairs: typeof slots) => pairs.flatMap(({ home, away }) => [home, away]);
    for (const part of [half(slots.slice(0, groupCount / 2)), half(slots.slice(groupCount / 2))]) {
      assert.equal(new Set(part.map((slot) => slot.group)).size, groupCount);
    }
    assert.equal(new Set(half(slots).map((slot) => `${slot.group}-${slot.rank}`)).size, groupCount * 2);
    for (const { home, away } of slots) assert.deepEqual([home.rank, away.rank], [1, 2]);
  });
}

test('Zu wenige Teilnehmer nennen den Grund je System.', () => {
  assert.equal(drawProblem('closed', 2, { format: 'round_robin', groupCount: null }), 'too-few-round-robin');
  assert.deepEqual(drawProblem('closed', 23, { format: 'groups', groupCount: 8 }), { groupsNeed: 8 });
  assert.equal(drawProblem('closed', 24, { format: 'groups', groupCount: 8 }), null);
});

test('Ein Unentschieden gibt es nur in Gruppenspielen.', () => {
  const open = match('a', 'b', null, null);
  assert.equal(resultProblem('running', { ...open, group: 1 }, 1, 1), null);
  assert.equal(resultProblem('running', open, 1, 1), 'draw');
});

test('Zeiten gibt es je Spieltag und für jede Runde der K.-o.-Phase.', () => {
  const mode = { format: 'round_robin', groupCount: null, advancing: null, thirdPlace: false } as const;
  assert.deepEqual(timedRoundKeys(mode, 4), ['matchday_2', 'matchday_3']);
  assert.deepEqual(timedRoundKeys({ format: 'groups', groupCount: 2, advancing: 2, thirdPlace: true }, 8),
    ['matchday_2', 'matchday_3', 'semifinal', 'third_place', 'final']);
  assert.deepEqual(timedRoundKeys({ format: 'groups', groupCount: 2, advancing: 1, thirdPlace: false }, 6),
    ['matchday_2', 'matchday_3', 'final']);
});

// Two groups of three, the first two go on. Seeds 1, 4, 5 are group A, seeds 2, 3, 6 group B; the entry of seed n is "n".
const course = (withdrawn: string[] = []): Course => ({
  format: 'groups', groupCount: 2, advancing: 2, thirdPlace: false, entryCount: 6,
  entries: assignGroups([1, 2, 3, 4, 5, 6], 2).flatMap((seeds, index) => seeds.map((seed) => ({
    entryId: String(seed), group: index + 1, seed,
    withdrawn: withdrawn.includes(String(seed)), withdrawnInGroups: withdrawn.includes(String(seed)),
  }))),
});
const stored = (id: string, group: number | null, round: number, position: number, home: string | null, away: string | null):
  SettleableMatch => ({
  id, group, round, position, thirdPlace: false, homeEntryId: home, awayEntryId: away,
  homeScore: null, awayScore: null, walkover: null, report: null,
});
const groupMatches = () => assignGroups(['1', '2', '3', '4', '5', '6'], 2).flatMap((members, index) =>
  roundRobinSchedule(members.length).map((fixture) => stored(
    `g${index + 1}.${fixture.matchday}`, index + 1, fixture.matchday, fixture.position,
    members[fixture.home]!, members[fixture.away]!,
  )));
// The lower seed wins every group match 2:0.
const playGroups = () => groupMatches().map((entryMatch) => {
  const homeWins = Number(entryMatch.homeEntryId) < Number(entryMatch.awayEntryId);
  return { ...entryMatch, homeScore: homeWins ? 2 : 0, awayScore: homeWins ? 0 : 2 };
});
const emptyTree = () => knockoutPlan(4, false).map((planned) =>
  stored(`k${planned.round}.${planned.position}`, null, planned.round, planned.position, null, null));
const apply = (settled: ReturnType<typeof settleTournament<SettleableMatch>>) =>
  settled.map(({ match: before, next }) => ({ ...before, ...next }));
const sides = (matches: SettleableMatch[], id: string) => {
  const found = matches.find((entryMatch) => entryMatch.id === id)!;
  return [found.homeEntryId, found.awayEntryId];
};

test('Die Tabellen füllen die erste K.-o.-Runde über Kreuz.', () => {
  const matches = apply(settleTournament(course(), [...playGroups(), ...emptyTree()]));
  assert.deepEqual(sides(matches, 'k1.0'), ['1', '3']);
  assert.deepEqual(sides(matches, 'k1.1'), ['2', '4']);
});

test('Eine Korrektur mit gleichem Sieger, aber anderen Plätzen ändert den Baum und nennt die abhängigen Spiele.', () => {
  // In group A seed 4 beats 5 only narrowly, and 5 beats 1: all three have one win.
  const circle = playGroups().map((entryMatch) => {
    if (entryMatch.group !== 1) return entryMatch;
    const pair = [entryMatch.homeEntryId, entryMatch.awayEntryId].sort().join('-');
    const winner = pair === '1-4' ? '1' : pair === '4-5' ? '4' : '5';
    const score = pair === '1-4' ? 5 : 1;
    return {
      ...entryMatch,
      homeScore: entryMatch.homeEntryId === winner ? score : 0,
      awayScore: entryMatch.awayEntryId === winner ? score : 0,
    };
  });
  const before = apply(settleTournament(course(), [...circle, ...emptyTree()]));
  assert.deepEqual(sides(before, 'k1.0'), ['1', '3']);
  const played = before.map((entryMatch) =>
    (entryMatch.id === 'k1.0' ? { ...entryMatch, homeScore: 2, awayScore: 1 } : entryMatch));
  const target = played.find((entryMatch) => entryMatch.group === 1
    && [entryMatch.homeEntryId, entryMatch.awayEntryId].includes('4')
    && [entryMatch.homeEntryId, entryMatch.awayEntryId].includes('5'))!;
  // 4 still beats 5, but now by far enough to pass everyone.
  const override = {
    matchId: target.id,
    homeScore: target.homeEntryId === '4' ? 20 : 0, awayScore: target.awayEntryId === '4' ? 20 : 0,
  };
  const settled = settleTournament(course(), played, override);
  assert.deepEqual(dependentsOf(settled, target.id).map(({ match: affected }) => affected.id), ['k1.0']);
  assert.deepEqual(sides(apply(settled), 'k1.0'), ['4', '3']);
});

test('Wer in der Gruppe ausscheidet, verliert die offenen Spiele kampflos und kommt nicht weiter.', () => {
  const matches = apply(settleTournament(course(['4', '5']), groupMatches()));
  const walkovers = matches.filter((entryMatch) => entryMatch.walkover);
  assert.equal(walkovers.length, 3);
  assert.equal(walkovers.filter((entryMatch) => entryMatch.walkover === 'none').length, 1);
});

test('Fehlt ein Qualifizierter, bleibt sein Platz leer und der Gegner gewinnt kampflos.', () => {
  const matches = apply(settleTournament(course(['4', '5']), [...apply(settleTournament(course(['4', '5']), groupMatches()))
    .map((entryMatch) => (entryMatch.walkover ? entryMatch : { ...entryMatch, homeScore: 1, awayScore: 0 })), ...emptyTree()]));
  const second = matches.find((entryMatch) => entryMatch.id === 'k1.1')!;
  assert.equal(second.awayEntryId, null);
  assert.equal(second.walkover, 'home');
  assert.deepEqual(sides(matches, 'k2.0')[1], second.homeEntryId);
});

test('Die K.-o.-Phase startet erst mit allen Gruppenergebnissen und nur einmal.', () => {
  const tournament = { format: 'groups', knockoutStartedAt: null } as const;
  assert.equal(knockoutStartProblem('running', tournament, groupMatches()), 'groups-open');
  assert.equal(knockoutStartProblem('running', tournament, playGroups()), null);
  assert.equal(knockoutStartProblem('running', { ...tournament, knockoutStartedAt: 'x' }, playGroups()), 'knockout-started');
});

test('Ein Ausscheiden aus der Gruppenphase lässt sich nach dem Start der K.-o.-Phase nicht zurücknehmen.', () => {
  const gone = { withdrawn: true, withdrawnInGroups: true };
  assert.equal(reinstateProblem('running', gone, false), null);
  assert.equal(reinstateProblem('running', gone, true), 'group-closed');
  assert.equal(reinstateProblem('running', { withdrawn: true, withdrawnInGroups: false }, true), null);
});

test('Wer die Gruppe nicht übersteht, zeigt seinen Gruppenplatz.', () => {
  const entries = course().entries;
  const matches = apply(settleTournament(course(), [...playGroups(), ...emptyTree()]));
  const places = settledPlaces({
    format: 'groups', groupCount: 2, advancing: 2, entryCount: 6, knockoutStartedAt: 'x', competitors: entries, matches,
  }, 'running', textsFor('de').tournaments);
  assert.equal(places.get('5'), '3. in Gruppe A');
  assert.equal(places.get('6'), '3. in Gruppe B');
  assert.equal(places.has('1'), false);
  assert.equal(qualifierEntry(groupTables(entries, matches), { group: 2, rank: 1 }), '2');
});
