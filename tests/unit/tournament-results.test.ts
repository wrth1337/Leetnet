import assert from 'node:assert/strict';
import test from 'node:test';
import { matchState, resultProblem } from '../../src/domain/tournament-knockout';
import {
  actingSide, answerProblem, isRepeatedReport, matchActions, maximumDisputeReasonLength, nextStep, parseDisputeReason,
  parseRevision, reportChangedSince, reportProblem, waitingForLeaders, type MatchReport,
} from '../../src/domain/tournament-results';
import type { Competitor, TournamentMatch } from '../../src/domain/tournaments';

const reporter = { id: '10', nickname: 'Tina' };
const report = (change: Partial<MatchReport> = {}): MatchReport => ({
  side: 'home', reporter, homeScore: 13, awayScore: 7, revision: 1, reportedAt: '2026-06-01T10:00:00.000Z',
  dispute: null, ...change,
});
const disputed = (change: Partial<MatchReport> = {}) =>
  report({ dispute: { by: { id: '20', nickname: 'Max' }, at: '2026-06-01T10:05:00.000Z', reason: null }, ...change });

const match = (change: Partial<TournamentMatch> = {}): TournamentMatch => ({
  id: '1', round: 1, position: 0, thirdPlace: false, group: null, homeEntryId: 'a', awayEntryId: 'b', homeScore: null,
  awayScore: null, walkover: null, decidedAt: null, decidedBy: null, report: null, ...change,
});

// Team a has the captain 10 and the member 11; team b has the captain 20.
const entrant = (entryId: string, name: string, mine: boolean, actorId: string, seed: number): Competitor => ({
  entryId, name, mine, actorId, withdrawn: false, withdrawnInGroups: false, group: null, seed, members: [],
});
const competitors: Competitor[] = [entrant('a', 'Null Pointer', true, '10', 1), entrant('b', 'Byte Club', false, '20', 2)];
const knockout = { format: 'knockout', groupCount: null, advancing: null, knockoutStartedAt: null } as const;

test('Ein Spiel ist spielbereit, gemeldet, strittig oder beendet.', () => {
  assert.equal(matchState(match()), 'ready');
  assert.equal(matchState(match({ awayEntryId: null })), 'waiting');
  assert.equal(matchState(match({ report: report() })), 'reported');
  assert.equal(matchState(match({ report: disputed() })), 'disputed');
  assert.equal(matchState(match({ report: report(), homeScore: 13, awayScore: 7 })), 'done');
});

test('Für eine Seite handelt nur der Spieler bzw. Kapitän.', () => {
  assert.equal(actingSide(match(), competitors, '10'), 'home');
  assert.equal(actingSide(match(), competitors, '20'), 'away');
  assert.equal(actingSide(match(), competitors, '11'), null, 'a plain team member');
  assert.equal(actingSide(match(), competitors, '99'), null, 'a stranger');
});

test('Die erlaubten Aktionen hängen von Seite, Meldung und Recht ab.', () => {
  const actions = (current: TournamentMatch, side: 'home' | 'away' | null, leader = false) =>
    matchActions('running', current, side, leader);
  assert.deepEqual(actions(match(), 'home'), ['report']);
  assert.deepEqual(actions(match(), 'away'), ['report']);
  assert.deepEqual(actions(match(), null), []);
  assert.deepEqual(actions(match(), null, true), ['enter']);
  assert.deepEqual(actions(match(), 'home', true), ['report', 'enter']);

  const reported = match({ report: report() });
  assert.deepEqual(actions(reported, 'home'), ['change']);
  assert.deepEqual(actions(reported, 'away'), ['confirm', 'dispute']);
  assert.deepEqual(actions(reported, null), []);
  assert.deepEqual(actions(reported, null, true), ['enter']);

  // After a dispute only the reporting side and a leader can move.
  const contested = match({ report: disputed() });
  assert.deepEqual(actions(contested, 'home'), ['change']);
  assert.deepEqual(actions(contested, 'away'), []);
  assert.deepEqual(actions(contested, null, true), ['enter']);

  assert.deepEqual(actions(match({ homeScore: 1, awayScore: 0 }), 'home', true), ['correct']);
  assert.deepEqual(actions(match({ homeScore: 1, awayScore: 0 }), 'home'), []);
  assert.deepEqual(actions(match({ walkover: 'home' }), null, true), []);
  assert.deepEqual(actions(match({ awayEntryId: null }), 'home', true), []);
  assert.deepEqual(matchActions('cancelled', reported, 'away', true), []);
});

test('Melden lehnt fremde Konten, die zweite Meldung und unmögliche Stände ab.', () => {
  assert.equal(reportProblem('running', match(), 'home', 13, 7), null);
  assert.equal(reportProblem('running', match(), null, 13, 7), 'not-your-match');
  assert.equal(reportProblem('running', match({ report: report() }), 'away', 7, 13), 'reported-by-other');
  assert.equal(reportProblem('running', match({ report: report() }), 'home', 13, 9), null, 'the reporter changes it');
  assert.equal(reportProblem('running', match({ report: disputed() }), 'home', 13, 9), null, 'also after a dispute');
  assert.equal(reportProblem('running', match({ report: disputed() }), 'away', 9, 13), 'reported-by-other');
  assert.equal(reportProblem('running', match({ report: disputed() }), 'home', 13, 7), 'unchanged', 'a dispute stays');
  assert.equal(isRepeatedReport(match({ report: report() }), 'home', 13, 7), true);
  assert.equal(isRepeatedReport(match({ report: report() }), 'home', 13, 9), false);
  assert.equal(isRepeatedReport(match({ report: disputed() }), 'home', 13, 7), false);
  assert.equal(isRepeatedReport(match(), 'home', 13, 7), false);
  assert.equal(reportProblem('running', match(), 'home', 7, 7), 'draw');
  assert.equal(reportProblem('running', match(), 'home', null, 7), 'score');
  assert.equal(reportProblem('running', match({ awayEntryId: null }), 'home', 1, 0), 'match-waiting');
  assert.equal(reportProblem('running', match({ homeScore: 1, awayScore: 0 }), 'home', 1, 0), 'decided');
  assert.equal(reportProblem('cancelled', match(), 'home', 1, 0), 'cancelled');
  assert.equal(reportProblem('closed', match(), 'home', 1, 0), 'not-running');
});

test('Bestätigen und Widersprechen gelten nur für die angezeigte Meldung der Gegenseite.', () => {
  const reported = match({ report: report({ revision: 2 }) });
  assert.equal(answerProblem('running', reported, 'away', 2), null);
  assert.equal(answerProblem('running', reported, 'away', 1), 'report-changed');
  assert.equal(answerProblem('running', reported, 'away', null), 'report-changed');
  assert.equal(answerProblem('running', reported, 'home', 2), 'own-report');
  assert.equal(answerProblem('running', reported, null, 2), 'not-your-match');
  assert.equal(answerProblem('running', match(), 'away', 1), 'no-report');
  assert.equal(answerProblem('running', match({ report: disputed() }), 'away', 1), 'disputed');
  assert.equal(answerProblem('running', match({ report: report(), homeScore: 13, awayScore: 7 }), 'away', 1), 'decided');
});

test('Die Turnierleitung trägt auch über eine Meldung oder einen Widerspruch ein, aber nicht nach der Bestätigung.', () => {
  assert.equal(resultProblem('running', match({ report: disputed() }), 2, 1), null);
  assert.equal(resultProblem('running', match({ report: report(), homeScore: 13, awayScore: 7 }), 2, 1), 'decided');
});

test('Der Eintrag der Turnierleitung gilt nur für die angezeigte Meldung.', () => {
  assert.equal(reportChangedSince(match(), null), false);
  assert.equal(reportChangedSince(match({ report: report({ revision: 2 }) }), 2), false);
  assert.equal(reportChangedSince(match({ report: report({ revision: 2 }) }), 1), true, 'changed meanwhile');
  assert.equal(reportChangedSince(match({ report: report() }), null), true, 'reported meanwhile');
});

test('„Dein Spiel“ nennt den nächsten Schritt des Kontos.', () => {
  const step = (current: TournamentMatch, accountId = '10', mine: 'a' | 'b' = 'a') => nextStep('running', {
    ...knockout, matches: [current], entryCount: 2,
    competitors: competitors.map((competitor) => ({ ...competitor, mine: competitor.entryId === mine })),
  }, accountId)?.kind;
  assert.equal(step(match()), 'report');
  assert.equal(step(match({ awayEntryId: null })), 'wait-opponent');
  assert.equal(step(match({ report: report() })), 'wait-confirmation');
  assert.equal(step(match({ report: report() }), '20', 'b'), 'confirm');
  assert.equal(step(match({ report: disputed() })), 'change');
  assert.equal(step(match({ report: disputed() }), '20', 'b'), 'disputed');
  assert.equal(step(match(), '11'), 'captain');

  const over = { ...knockout, matches: [match({ homeScore: 13, awayScore: 7 })], entryCount: 2, competitors };
  assert.deepEqual(nextStep('finished', over, '10'), { kind: 'placed', placement: { from: 1, to: 1 } });
  const spectator = { ...over, competitors: competitors.map((competitor) => ({ ...competitor, mine: false })) };
  assert.equal(nextStep('finished', spectator, '99'), null);
  assert.equal(nextStep('cancelled', { ...over, matches: [match()] }, '10'), null);
});

test('Auf die Turnierleitung warten nur die strittigen Spiele.', () => {
  const waiting = waitingForLeaders([
    match({ id: '3', position: 2, report: disputed() }),
    match({ id: '1', position: 0, report: report() }),
    match({ id: '2', position: 1, report: disputed() }),
    match({ id: '4', position: 3, report: disputed(), homeScore: 2, awayScore: 0 }),
  ]);
  assert.deepEqual(waiting.map((entry) => entry.id), ['2', '3']);
});

test('Begründung und Revision werden geprüft.', () => {
  assert.equal(parseDisputeReason('  Es stand\n 13:11. '), 'Es stand 13:11.');
  assert.equal(parseDisputeReason('   '), null);
  assert.equal(parseDisputeReason(null), null);
  assert.equal(parseDisputeReason('a'.repeat(maximumDisputeReasonLength))?.valueOf(), 'a'.repeat(maximumDisputeReasonLength));
  assert.equal(parseDisputeReason('a'.repeat(maximumDisputeReasonLength + 1)), false);
  assert.equal(parseRevision('3'), 3);
  for (const wrong of ['0', '-1', '1.5', '', null, 3]) assert.equal(parseRevision(wrong), null);
});

test('In der Gruppe darf ein Unentschieden gemeldet werden.', () => {
  assert.equal(reportProblem('running', match({ group: 1 }), 'home', 1, 1), null);
  assert.equal(reportProblem('running', match(), 'home', 1, 1), 'draw');
});

test('Nach den eigenen Gruppenspielen wartet man auf die K.-o.-Phase, in der Tabelle auf das Ende.', () => {
  const grouped = {
    format: 'groups', groupCount: 2, advancing: 1, knockoutStartedAt: null, entryCount: 6,
    competitors: competitors.map((competitor) => ({ ...competitor, group: 1 })),
    matches: [match({ group: 1, homeScore: 1, awayScore: 1 })],
  } as const;
  assert.equal(nextStep('running', grouped, '10')?.kind, 'wait-knockout');
  assert.deepEqual(nextStep('running', { ...grouped, knockoutStartedAt: 'x' }, '10'), { kind: 'group-placed', group: 1, place: 1 });
  const table = { ...grouped, format: 'round_robin', groupCount: null, advancing: null } as const;
  assert.equal(nextStep('running', table, '10')?.kind, 'wait-table');
  assert.deepEqual(nextStep('finished', table, '10'), { kind: 'placed', placement: { from: 1, to: 1 } });
});
