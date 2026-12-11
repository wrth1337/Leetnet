import assert from 'node:assert/strict';
import test from 'node:test';
import { textsFor } from '../../src/domain/i18n/texts';
import {
  bracketSize, currentSeeding, drawProblem, drawSeeding, inPlayOrder, knockoutPlan, loserSlot, matchState, moveSeed,
  parseScore, placementLabel, placements, resultProblem, roundCount, roundKey, roundKeyLabel, roundOutOfOrder,
  roundTimeKeys, seedOrder, startProblem, winnerLeadsTo, winnerOf, winnerSlot, type MatchResult, type Place,
} from '../../src/domain/tournament-knockout';

const labels = (entries: number, thirdPlace = false) => {
  const total = roundCount(entries);
  return [...new Set(inPlayOrder(knockoutPlan(entries, thirdPlace)).map((match) => roundKeyLabel(roundKey(match, total), textsFor('de').tournaments)))];
};
const pairs = (entries: number, round: number) => knockoutPlan(entries, false)
  .filter((match) => match.round === round)
  .map((match) => [match.home, match.away]);

type Match = Place & MatchResult;

// Plays the whole bracket; the better seed wins every match.
function playOut(entries: number, thirdPlace: boolean): Match[] {
  const total = roundCount(entries);
  const matches: Match[] = inPlayOrder(knockoutPlan(entries, thirdPlace)).map((match) => ({
    round: match.round, position: match.position, thirdPlace: match.thirdPlace,
    homeEntryId: match.home === null ? null : String(match.home),
    awayEntryId: match.away === null ? null : String(match.away),
    homeScore: null, awayScore: null, walkover: null,
  }));
  const fill = (slot: ReturnType<typeof winnerSlot>, entryId: string) => {
    if (!slot) return;
    const target = matches.find((match) => match.round === slot.round && match.position === slot.position
      && match.thirdPlace === slot.thirdPlace)!;
    target[slot.side === 'home' ? 'homeEntryId' : 'awayEntryId'] = entryId;
  };
  for (const match of matches) {
    assert.equal(matchState(match), 'ready', `round ${match.round} position ${match.position} has two opponents`);
    const [home, away] = [Number(match.homeEntryId), Number(match.awayEntryId)];
    Object.assign(match, home < away ? { homeScore: 1, awayScore: 0 } : { homeScore: 0, awayScore: 1 });
    fill(winnerSlot(match, total), String(Math.min(home, away)));
    fill(loserSlot(match, total, matches.some((other) => other.thirdPlace)), String(Math.max(home, away)));
  }
  return matches;
}

const places = (entries: number, thirdPlace: boolean) => {
  const settled = placements(playOut(entries, thirdPlace), entries);
  return Array.from({ length: entries }, (_, index) => placementLabel(settled.get(String(index + 1))!, textsFor('de').tournaments));
};

test('the seeding order keeps the two best seeds apart until the final', () => {
  assert.deepEqual(seedOrder(2), [1, 2]);
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  const order = seedOrder(64);
  assert.equal(new Set(order).size, 64);
  assert.ok(order.indexOf(1) < 32 && order.indexOf(2) >= 32);
});

test('two entries play only the final', () => {
  assert.equal(bracketSize(2), 2);
  assert.deepEqual(knockoutPlan(2, true), [{ round: 1, position: 0, thirdPlace: false, home: 1, away: 2 }]);
  assert.deepEqual(labels(2), ['Finale']);
  assert.deepEqual(places(2, false), ['1. Platz', '2. Platz']);
});

test('three entries: the top seed has a bye and stands in the final', () => {
  assert.equal(bracketSize(3), 4);
  assert.deepEqual(pairs(3, 1), [[2, 3]]);
  assert.deepEqual(pairs(3, 2), [[1, null]]);
  assert.equal(knockoutPlan(3, true).some((match) => match.thirdPlace), false, 'no match for third place below four');
  assert.deepEqual(places(3, true), ['1. Platz', '2. Platz', '3. Platz']);
});

test('five entries: three byes go to the three top seeds', () => {
  assert.deepEqual(pairs(5, 1), [[4, 5]]);
  assert.deepEqual(pairs(5, 2), [[1, null], [2, 3]]);
  assert.equal(knockoutPlan(5, false).length, 4);
  assert.equal(knockoutPlan(5, true).length, 5);
  assert.deepEqual(places(5, false), ['1. Platz', '2. Platz', '3.–4. Platz', '3.–4. Platz', '5. Platz']);
  assert.deepEqual(places(5, true), ['1. Platz', '2. Platz', '3. Platz', '4. Platz', '5. Platz']);
});

test('eight entries play seven matches, or eight with a match for third place', () => {
  assert.deepEqual(pairs(8, 1), [[1, 8], [4, 5], [2, 7], [3, 6]]);
  assert.equal(knockoutPlan(8, false).length, 7);
  assert.equal(knockoutPlan(8, true).length, 8);
  assert.deepEqual(labels(8, true), ['Viertelfinale', 'Halbfinale', 'Spiel um Platz 3', 'Finale']);
  assert.deepEqual(places(8, false).slice(0, 5), ['1. Platz', '2. Platz', '3.–4. Platz', '3.–4. Platz', '5.–8. Platz']);
  assert.deepEqual(places(8, true).slice(0, 4), ['1. Platz', '2. Platz', '3. Platz', '4. Platz']);
});

test('sixty-four entries play through six rounds', () => {
  assert.equal(knockoutPlan(64, false).length, 63);
  assert.equal(knockoutPlan(64, true).length, 64);
  assert.deepEqual(labels(64), ['Runde der 64', 'Runde der 32', 'Achtelfinale', 'Viertelfinale', 'Halbfinale', 'Finale']);
  const all = places(64, false);
  assert.equal(all[0], '1. Platz');
  assert.equal(all[63], '33.–64. Platz');
  assert.equal(places(33, true).at(-1), '33. Platz', 'with byes the span ends at the number of entries');
});

test('the winner moves on, and the losers of the semi-finals meet for third place', () => {
  const quarterfinal = { round: 1, position: 3, thirdPlace: false };
  assert.deepEqual(winnerSlot(quarterfinal, 3), { round: 2, position: 1, thirdPlace: false, side: 'away' });
  assert.equal(loserSlot(quarterfinal, 3, true), null);
  assert.deepEqual(loserSlot({ round: 2, position: 0, thirdPlace: false }, 3, true),
    { round: 3, position: 0, thirdPlace: true, side: 'home' });
  assert.equal(loserSlot({ round: 2, position: 0, thirdPlace: false }, 3, false), null);
  assert.equal(winnerSlot({ round: 3, position: 0, thirdPlace: false }, 3), null);
  assert.equal(winnerSlot({ round: 3, position: 0, thirdPlace: true }, 3), null);
  assert.equal(winnerLeadsTo({ round: 2, position: 0, thirdPlace: false }, 3, textsFor('de').tournaments), 'Sieger ins Finale');
  assert.equal(winnerLeadsTo({ round: 2, position: 0, thirdPlace: false }, 3, textsFor('en').tournaments), 'Winner to the final');
  assert.equal(winnerLeadsTo({ round: 3, position: 0, thirdPlace: false }, 3, textsFor('de').tournaments), null);
});

test('a result needs two opponents, two scores and a winner, and stays once entered', () => {
  const open = { homeEntryId: '1', awayEntryId: '2', homeScore: null, awayScore: null, walkover: null };
  assert.equal(resultProblem('running', open, 2, 1), null);
  assert.equal(resultProblem('running', open, 1, 1), 'draw');
  assert.equal(resultProblem('running', open, null, 1), 'score');
  assert.equal(resultProblem('running', { ...open, awayEntryId: null }, 2, 1), 'match-waiting');
  assert.equal(resultProblem('running', { ...open, homeScore: 2, awayScore: 1 }, 0, 1), 'decided');
  assert.equal(resultProblem('closed', open, 2, 1), 'not-running');
  assert.equal(resultProblem('cancelled', open, 2, 1), 'cancelled');
  assert.equal(winnerOf({ ...open, homeScore: 0, awayScore: 3 }), '2');
  assert.deepEqual(['0', '999', '1000', '-1', '1,5', '', 3].map(parseScore), [0, 999, null, null, null, null, null]);
});

test('a draw shuffles with the numbers it is given', () => {
  assert.deepEqual(drawSeeding(['a', 'b', 'c'], () => 0), ['b', 'c', 'a']);
  assert.deepEqual(drawSeeding(['a', 'b', 'c'], (maximum) => maximum - 1), ['a', 'b', 'c']);
});

test('the seeding counts only while the entries it was drawn for are unchanged', () => {
  const entries = [{ id: 'a', seed: 2 }, { id: 'b', seed: 1 }];
  assert.deepEqual(currentSeeding(entries, 2), ['b', 'a']);
  assert.equal(currentSeeding([...entries, { id: 'c', seed: null }], 2), null, 'somebody joined');
  assert.equal(currentSeeding(entries.slice(1), 2), null, 'somebody left, even the last seed');
  assert.equal(currentSeeding([{ id: 'a', seed: null }], null), null, 'never drawn');
});

test('moving a seed swaps it with its neighbour', () => {
  assert.deepEqual(moveSeed(['a', 'b', 'c'], 'b', 'up'), ['b', 'a', 'c']);
  assert.deepEqual(moveSeed(['a', 'b', 'c'], 'b', 'down'), ['a', 'c', 'b']);
  assert.equal(moveSeed(['a', 'b'], 'a', 'up'), null);
  assert.equal(moveSeed(['a', 'b'], 'x', 'down'), null);
});

test('drawing and starting need a closed registration, two entries and the shown seeding', () => {
  assert.equal(drawProblem('closed', 2), null);
  assert.equal(drawProblem('closed', 1), 'too-few');
  assert.equal(drawProblem('open', 2), 'still-open');
  assert.equal(drawProblem('running', 2), 'started');
  assert.equal(drawProblem('cancelled', 2), 'cancelled');
  assert.equal(startProblem('closed', 2, ['a', 'b'], ['a', 'b']), null);
  assert.equal(startProblem('closed', 2, ['a', 'b'], ['b', 'a']), 'seeding-changed');
  assert.equal(startProblem('closed', 2, null, ['a', 'b']), 'not-drawn');
  assert.equal(startProblem('finished', 2, ['a', 'b'], ['a', 'b']), 'started');
});

test('only the rounds after the first can have a time', () => {
  assert.deepEqual(roundTimeKeys(2, true), []);
  assert.deepEqual(roundTimeKeys(3, true), ['final']);
  assert.deepEqual(roundTimeKeys(4, true), ['third_place', 'final']);
  assert.deepEqual(roundTimeKeys(16, false), ['quarterfinal', 'semifinal', 'final']);
});

test('a round never begins before the one before it', () => {
  const at = (hour: number) => new Date(Date.UTC(2027, 0, 1, hour));
  const keys = roundTimeKeys(16, true);
  assert.deepEqual(keys, ['quarterfinal', 'semifinal', 'third_place', 'final']);
  assert.equal(roundOutOfOrder({ quarterfinal: at(12), semifinal: at(14), third_place: at(14), final: at(16) }, at(10), keys), null);
  assert.equal(roundOutOfOrder({ quarterfinal: at(9) }, at(10), keys), 'quarterfinal');
  assert.equal(roundOutOfOrder({ semifinal: at(14), final: at(13) }, at(10), keys), 'final');
  assert.equal(roundOutOfOrder({ semifinal: at(14), third_place: at(13) }, at(10), keys), 'third_place');
  assert.equal(roundOutOfOrder({ third_place: at(17), final: at(16) }, at(10), keys), null, 'third place may follow the final');
});
