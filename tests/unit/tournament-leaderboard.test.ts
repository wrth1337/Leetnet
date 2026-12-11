import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textsFor } from '../../src/domain/i18n/texts';
import { settledPlaces } from '../../src/domain/tournament-groups';
import {
  attemptProblem, closeProblem, decisionProblem, formatAttempt, maximumTime, parseAttempt, ranking, usedAttempts,
  type AttemptStatus,
} from '../../src/domain/tournament-leaderboard';
import { normalizeTournamentInput, participantCount, registrationState, tournamentState } from '../../src/domain/tournaments';

const attempt = (id: string, entryId: string, value: number, minute: number, status: AttemptStatus = 'accepted') =>
  ({ id, entryId, value, status, reportedAt: `2026-12-11T18:${String(minute).padStart(2, '0')}:00.000Z` });

const entries = ['anna', 'ben', 'cleo'];
const order = (rows: ReturnType<typeof ranking>) => rows.map((row) => [row.entryId, row.place, row.best]);

test('the best valid attempt counts: highest points, shortest time', () => {
  const attempts = [
    attempt('1', 'anna', 10, 0), attempt('2', 'anna', 30, 1), attempt('3', 'ben', 20, 2),
    attempt('4', 'ben', 99, 3, 'open'), attempt('5', 'cleo', 99, 4, 'rejected'),
  ];
  assert.deepEqual(order(ranking('points', entries, attempts)), [['anna', 1, 30], ['ben', 2, 20], ['cleo', null, null]]);
  assert.deepEqual(order(ranking('time', entries, attempts)), [['anna', 1, 10], ['ben', 2, 20], ['cleo', null, null]]);
});

test('of two equal values the one reported earlier is ahead, so no place is shared', () => {
  const attempts = [attempt('1', 'anna', 50, 5), attempt('2', 'ben', 50, 4), attempt('3', 'cleo', 50, 6)];
  for (const scoring of ['points', 'time'] as const) {
    assert.deepEqual(ranking(scoring, entries, attempts).map((row) => [row.entryId, row.place]),
      [['ben', 1], ['anna', 2], ['cleo', 3]]);
  }
  // A later attempt with the same value does not move the own entry back.
  assert.equal(ranking('points', entries, [...attempts, attempt('4', 'ben', 50, 30)])[0]!.entryId, 'ben');
});

test('a time is read as m:ss,hh and shown the same way', () => {
  assert.equal(parseAttempt('time', '1:05,30'), 6530);
  assert.equal(parseAttempt('time', ' 0:00,01 '), 1);
  assert.equal(parseAttempt('time', '999:59,99'), maximumTime);
  for (const wrong of ['0:00,00', '1000:00,00', '1:60,00', '1:5,00', '1:05', '1:05:30', '65,30', '', null]) {
    assert.equal(parseAttempt('time', wrong), null, String(wrong));
  }
  assert.equal(parseAttempt('time', '1:05.30'), 6530);
  assert.equal(formatAttempt('time', 6530, 'de'), '1:05,30');
  assert.equal(formatAttempt('time', 6530, 'en'), '1:05.30');
  assert.equal(formatAttempt('time', 1, 'de'), '0:00,01');
});

test('points are whole numbers up to 999,999', () => {
  assert.equal(parseAttempt('points', '0'), 0);
  assert.equal(parseAttempt('points', '999999'), 999_999);
  for (const wrong of ['1000000', '-1', '1,5', '1.000', '', 5]) assert.equal(parseAttempt('points', wrong), null, String(wrong));
  assert.equal(formatAttempt('points', 12_500, 'de'), '12.500');
});

test('open and valid attempts count towards the limit, rejected ones do not', () => {
  const attempts = [attempt('1', 'anna', 1, 0), attempt('2', 'anna', 1, 1, 'open'), attempt('3', 'anna', 1, 2, 'rejected')];
  assert.equal(usedAttempts(attempts, 'anna'), 2);
  assert.equal(attemptProblem('running', 2, 3), null);
  assert.equal(attemptProblem('running', 3, 3), 'attempt-limit');
  assert.equal(attemptProblem('running', 300, null), null);
  assert.equal(attemptProblem('open', 0, 3), 'not-running');
  assert.equal(attemptProblem('finished', 0, 3), 'finished');
});

test('an open attempt is decided once, a valid one can still be rejected, and closing waits for the open ones', () => {
  assert.equal(decisionProblem('running', 'open', 'accepted'), null);
  assert.equal(decisionProblem('running', 'accepted', 'rejected'), null);
  assert.equal(decisionProblem('running', 'accepted', 'accepted'), 'attempt-decided');
  assert.equal(decisionProblem('running', 'rejected', 'accepted'), 'attempt-decided');
  assert.equal(closeProblem('running', [attempt('1', 'anna', 1, 0, 'open')]), 'attempts-open');
  assert.equal(closeProblem('running', [attempt('1', 'anna', 1, 0, 'rejected')]), null);
  assert.equal(closeProblem('finished', []), 'finished');
});

test('a leaderboard runs from its start until it is closed and takes registrations all along', () => {
  const start = '2026-12-11T18:00:00.000Z';
  const course = {
    format: 'leaderboard' as const, startsAt: start, registrationClosesAt: start, cancelledAt: null, startedAt: null,
    finished: false,
  };
  assert.equal(tournamentState(course, Date.parse(start) - 1), 'open');
  assert.equal(tournamentState(course, Date.parse(start)), 'running');
  assert.equal(tournamentState({ ...course, startedAt: start, finished: true }, Date.parse(start)), 'finished');
  assert.equal(registrationState('leaderboard', 'running'), 'open');
  assert.equal(registrationState('leaderboard', 'finished'), 'finished');
  assert.equal(registrationState('knockout', 'running'), 'running');
});

test('a leaderboard needs a scoring; maximum and attempt limit are optional, a deadline does not exist', () => {
  const fields = {
    title: 'Jenga', format: 'leaderboard', scoring: 'time', maxParticipants: '', attemptLimit: '', startsAt: '2026-12-11T20:00',
    registrationClosesAt: '2026-12-11T10:00', location: '', gameMode: '', rules: '', thirdPlace: 'on',
  };
  const input = normalizeTournamentInput(fields);
  assert.ok(!('problem' in input));
  assert.deepEqual(
    [input.maxParticipants, input.attemptLimit, input.scoring, input.thirdPlace], [null, null, 'time', false],
  );
  assert.equal(input.registrationClosesAt.getTime(), input.startsAt.getTime());
  const problemOf = (change: Record<string, string>) => {
    const result = normalizeTournamentInput({ ...fields, ...change });
    return 'problem' in result ? result.problem : null;
  };
  assert.equal(problemOf({ scoring: '' }), 'scoring');
  assert.equal(problemOf({ attemptLimit: '10' }), null);
  assert.equal(problemOf({ attemptLimit: '11' }), 'attempt-limit');
  assert.equal(problemOf({ attemptLimit: '0' }), 'attempt-limit');
  assert.equal(problemOf({ maxParticipants: '1' }), 'max');
  assert.equal(problemOf({ format: 'knockout' }), 'max');
  assert.equal(participantCount({ entryCount: 5, maxParticipants: null, entryKind: 'solo' }, textsFor('de').tournaments), '5 Teilnehmer');
  assert.equal(participantCount({ entryCount: 5, maxParticipants: null, entryKind: 'solo' }, textsFor('en').tournaments), '5 participants');
});

test('places are shown once the leaderboard is finished', () => {
  const tournament = {
    format: 'leaderboard' as const, groupCount: null, advancing: null, entryCount: 3, knockoutStartedAt: null,
    competitors: entries.map((entryId) => ({ entryId, group: null, seed: null, withdrawnInGroups: false })),
    matches: [], scoring: 'points' as const,
    attempts: [{ ...attempt('1', 'ben', 5, 0), reporter: { id: '1', nickname: 'Ben' }, decidedAt: null, decidedBy: null }],
  };
  assert.deepEqual([...settledPlaces(tournament, 'running', textsFor('de').tournaments)], []);
  assert.deepEqual([...settledPlaces(tournament, 'finished', textsFor('de').tournaments)], [['ben', '1. Platz']]);
  assert.deepEqual([...settledPlaces(tournament, 'finished', textsFor('en').tournaments)], [['ben', '1st place']]);
});
