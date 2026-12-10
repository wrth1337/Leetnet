import assert from 'node:assert/strict';
import test from 'node:test';
import {
  correctionProblem, dependentsOf, dropOutProblem, reinstateProblem, settleKnockout, wereShown, type Override,
  type SettleableMatch,
} from '../../src/domain/tournament-corrections';
import { isDecided, knockoutPlan, placements, winnerOf } from '../../src/domain/tournament-knockout';

type Match = SettleableMatch;

// The tree of a new tournament; the entry of seed n is "n".
const tree = (entries: number, thirdPlace = false): Match[] => knockoutPlan(entries, thirdPlace).map((match) => ({
  id: `${match.thirdPlace ? 'third' : match.round}.${match.position}`,
  round: match.round, position: match.position, thirdPlace: match.thirdPlace,
  homeEntryId: match.home === null ? null : String(match.home),
  awayEntryId: match.away === null ? null : String(match.away),
  homeScore: null, awayScore: null, walkover: null, report: null,
}));

const none = new Set<string>();
const settle = (matches: Match[], entries: number, withdrawn: Set<string> = none, override?: Override) =>
  settleKnockout(matches, entries, withdrawn, override).map(({ match, next, dropsReport }) =>
    ({ ...match, ...next, report: dropsReport ? null : match.report }));
const play = (matches: Match[], entries: number, id: string, home = 2, away = 0) =>
  settle(matches, entries, none, { matchId: id, homeScore: home, awayScore: away });
const find = (matches: Match[], id: string) => matches.find((match) => match.id === id)!;
const sides = (matches: Match[], id: string) => [find(matches, id).homeEntryId, find(matches, id).awayEntryId];
const ids = (affected: { match: Match }[]) => affected.map(({ match }) => match.id).sort();

test('Ein Ergebnis bringt Sieger und im Halbfinale den Verlierer weiter.', () => {
  let matches = tree(4, true);
  matches = play(matches, 4, '1.0');
  matches = play(matches, 4, '1.1', 0, 2);
  assert.deepEqual(sides(matches, '2.0'), ['1', '3']);
  assert.deepEqual(sides(matches, 'third.0'), ['4', '2']);
});

// Eight entries with a match for third place, played up to the final.
function playedOut() {
  let matches = tree(8, true);
  for (const id of ['1.0', '1.1', '1.2', '1.3', '2.0', '2.1', 'third.0', '3.0']) matches = play(matches, 8, id);
  return matches;
}

test('Eine Korrektur mit neuem Sieger leert alle abhängigen Spiele über mehrere Runden.', () => {
  const before = playedOut();
  const override = { matchId: '1.0', homeScore: 0, awayScore: 2 };
  const settled = settleKnockout(before, 8, none, override);
  assert.deepEqual(ids(dependentsOf(settled, '1.0')), ['2.0', '3.0', 'third.0']);

  const after = settle(before, 8, none, override);
  assert.deepEqual(sides(after, '2.0'), [find(before, '1.0').awayEntryId, find(before, '2.0').awayEntryId]);
  assert.equal(isDecided(find(after, '2.0')), false);
  // The other half stays: its finalist and its loser keep their places.
  assert.equal(find(after, '3.0').awayEntryId, find(before, '3.0').awayEntryId);
  assert.equal(find(after, '3.0').homeEntryId, null);
  assert.equal(find(after, 'third.0').awayEntryId, find(before, 'third.0').awayEntryId);
  assert.equal(isDecided(find(after, 'third.0')), false);
  assert.equal(isDecided(find(after, '2.1')), true);
});

test('Bleibt der Sieger gleich, ändert sich nur der Stand.', () => {
  const before = playedOut();
  const settled = settleKnockout(before, 8, none, { matchId: '1.0', homeScore: 16, awayScore: 14 });
  assert.deepEqual(dependentsOf(settled, '1.0'), []);
  assert.deepEqual(settled.filter((entry) => entry.changed).map((entry) => entry.match.id), ['1.0']);
});

test('Eine Meldung im Folgespiel zählt als abhängig und verfällt.', () => {
  let matches = tree(4);
  matches = play(play(matches, 4, '1.0'), 4, '1.1');
  find(matches, '2.0').report = {};
  const settled = settleKnockout(matches, 4, none, { matchId: '1.0', homeScore: 0, awayScore: 2 });
  assert.deepEqual(ids(dependentsOf(settled, '1.0')), ['2.0']);
  assert.equal(settled.find((entry) => entry.match.id === '2.0')!.dropsReport, true);
});

test('Beim Bestätigen bleibt die Meldung, beim Eintrag der Leitung verfällt sie.', () => {
  const matches = tree(2);
  find(matches, '1.0').report = {};
  const override = { matchId: '1.0', homeScore: 2, awayScore: 0 };
  assert.equal(settleKnockout(matches, 2, none, { ...override, keepsReport: true })[0]!.dropsReport, false);
  assert.equal(settleKnockout(matches, 2, none, override)[0]!.dropsReport, true);
});

test('Wer ausscheidet, verliert sein offenes Spiel kampflos; Gespieltes bleibt.', () => {
  const matches = play(tree(4), 4, '1.0');
  find(matches, '1.1').report = {};
  const settled = settleKnockout(matches, 4, new Set(['2']));
  const semi = settled.find((entry) => entry.match.id === '1.1')!;
  assert.equal(winnerOf(semi.next), '3');
  assert.equal(semi.dropsReport, true);
  assert.equal(settled.find((entry) => entry.match.id === '1.0')!.changed, false);

  // The winner of the first semi-final drops out before the final: it was played, the final is not.
  const after = settle(settle(matches, 4, new Set(['2'])), 4, new Set(['2', '1']));
  assert.equal(find(after, '1.0').homeScore, 2);
  assert.equal(winnerOf(find(after, '2.0')), '3');
});

test('Ein kampfloser Sieg entsteht, sobald der Gegner eines Ausgeschiedenen feststeht, auch nach einem Freilos.', () => {
  // With three entries seed 1 stands in the final from the start.
  const waiting = settle(tree(3), 3, new Set(['1']));
  assert.equal(isDecided(find(waiting, '2.0')), false);
  const after = settle(waiting, 3, new Set(['1']), { matchId: '1.1', homeScore: 2, awayScore: 0 });
  assert.equal(winnerOf(find(after, '2.0')), '2');
});

test('Scheiden beide Gegner aus, rückt niemand nach und der nächste Gegner gewinnt kampflos.', () => {
  const out = new Set(['1', '4']);
  const matches = settle(tree(4, true), 4, out);
  assert.equal(find(matches, '1.0').walkover, 'none');
  assert.equal(isDecided(find(matches, '2.0')), false, 'the final waits for the other semi-final');
  const after = settle(matches, 4, out, { matchId: '1.1', homeScore: 2, awayScore: 0 });
  assert.equal(winnerOf(find(after, '2.0')), '2');
  assert.equal(winnerOf(find(after, 'third.0')), '3');
});

test('Scheiden beide Finalisten aus, endet das Turnier ohne Sieger.', () => {
  const matches = play(play(tree(4), 4, '1.0'), 4, '1.1');
  const after = settle(matches, 4, new Set(['1', '2']));
  assert.equal(find(after, '2.0').walkover, 'none');
  assert.ok(after.every(isDecided));
  const places = placements(after, 4);
  assert.equal(places.get('1'), undefined);
  assert.equal(places.get('2'), undefined);
});

test('Scheidet nach seinem kampflosen Sieg auch der Sieger aus, bleibt Gespieltes bestehen.', () => {
  // Seed 8 drops out, so seed 1 gets the quarter-final for free and then plays the semi-final.
  let matches = settle(tree(8), 8, new Set(['8']));
  const quarter = matches.find((match) => match.walkover)!;
  for (const id of ['1.1', '2.0']) {
    matches = settle(matches, 8, new Set(['8']), { matchId: id, homeScore: 2, awayScore: 0 });
  }
  const settled = settleKnockout(matches, 8, new Set(['8', '1']));
  assert.deepEqual(dependentsOf(settled), []);
  assert.deepEqual(settled.filter((entry) => entry.changed), []);
  assert.equal(winnerOf(find(settle(matches, 8, new Set(['8', '1'])), quarter.id)), '1');
});

test('Erscheint nach dem einen Finalisten auch der andere nicht, hat das Finale keinen Sieger.', () => {
  const played = play(play(tree(4), 4, '1.0'), 4, '1.1');
  // The semi-finals were played, the final is given to seed 2, who then drops out as well.
  const first = settle(played, 4, new Set(['1']));
  assert.equal(winnerOf(find(first, '2.0')), '2');
  assert.equal(dropOutProblem('finished', { entryId: '2', withdrawn: false }, first), null);
  assert.equal(dropOutProblem('finished', { entryId: '3', withdrawn: false }, first), 'finished');
  const second = settle(first, 4, new Set(['1', '2']));
  assert.equal(find(second, '2.0').walkover, 'none');
  assert.equal(find(second, '1.0').homeScore, 2);
});

test('Die Rücknahme öffnet kampflose Spiele wieder und nennt die abhängigen.', () => {
  const dropped = settle(tree(4), 4, new Set(['1']));
  const played = settle(settle(dropped, 4, new Set(['1']), { matchId: '1.1', homeScore: 2, awayScore: 0 }), 4,
    new Set(['1']), { matchId: '2.0', homeScore: 2, awayScore: 0 });
  const settled = settleKnockout(played, 4, none);
  assert.deepEqual(ids(dependentsOf(settled)), ['1.0', '2.0']);
  const after = settle(played, 4);
  assert.equal(isDecided(find(after, '1.0')), false);
  assert.deepEqual(sides(after, '2.0'), [null, '2']);
});

test('Nur eine vollständig gezeigte Liste gilt.', () => {
  const affected = [{ match: { id: '5' } }, { match: { id: '7' } }];
  assert.equal(wereShown(affected, ['7', '5']), true);
  assert.equal(wereShown(affected, ['5', '6', '7']), true, 'less is affected than was shown');
  assert.equal(wereShown(affected, ['5']), false);
});

test('Korrigieren, Ausscheiden und Zurücknehmen haben ihre Grenzen.', () => {
  const sideIds = { homeEntryId: '1', awayEntryId: '2' };
  const done = { ...sideIds, homeScore: 2, awayScore: 1, walkover: null };
  assert.equal(correctionProblem('running', done, 1, 2), null);
  assert.equal(correctionProblem('finished', done, 1, 2), null);
  assert.equal(correctionProblem('cancelled', done, 1, 2), 'cancelled');
  assert.equal(correctionProblem('closed', done, 1, 2), 'not-running');
  assert.equal(correctionProblem('running', { ...done, homeScore: null, awayScore: null }, 1, 2), 'not-decided');
  assert.equal(
    correctionProblem('running', { ...sideIds, homeScore: null, awayScore: null, walkover: 'home' }, 1, 2), 'walkover');
  assert.equal(correctionProblem('running', done, null, 2), 'score');
  assert.equal(correctionProblem('running', done, 2, 2), 'draw');

  const entry = { entryId: '1', withdrawn: false };
  const final = [{ ...done, round: 1, position: 0, thirdPlace: false }];
  assert.equal(dropOutProblem('running', entry, final), null);
  assert.equal(dropOutProblem('running', { ...entry, withdrawn: true }, final), 'withdrawn');
  assert.equal(dropOutProblem('finished', entry, final), 'finished', 'the final was played');
  assert.equal(dropOutProblem('closed', entry, []), 'not-running');
  assert.equal(reinstateProblem('finished', { withdrawn: true }), null);
  assert.equal(reinstateProblem('running', { withdrawn: false }), 'not-withdrawn');
  assert.equal(reinstateProblem('cancelled', { withdrawn: true }), 'cancelled');
});
