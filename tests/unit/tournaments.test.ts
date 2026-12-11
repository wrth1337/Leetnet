import assert from 'node:assert/strict';
import test from 'node:test';
import { textsFor } from '../../src/domain/i18n/texts';

const de = textsFor('de').tournaments;

import { parseBerlinLocalTime } from '../../src/domain/schedule';
import {
  admissionProblem, canCancel, canCloseRegistration, canDelete, canManageTournaments, canRemoveEntries, groupTournaments,
  maximumIsBelowEntries, normalizeTournamentInput, registrationProblem, stateLabel, tournamentState,
  withdrawalProblem, type TournamentSummary,
} from '../../src/domain/tournaments';

const at = (local: string) => parseBerlinLocalTime(local)!;
const fields = {
  title: ' Mario Kart ', format: 'knockout', maxParticipants: '8', startsAt: '2026-12-11T20:00',
  registrationClosesAt: '', location: ' ', gameMode: 'Best of 3', rules: '',
};
const problemOf = (change: Partial<Record<keyof typeof fields, unknown>>) => {
  const result = normalizeTournamentInput({ ...fields, ...change });
  return 'problem' in result ? result.problem : null;
};

test('an empty deadline is the start; optional fields stay empty', () => {
  const result = normalizeTournamentInput(fields);
  assert.ok(!('problem' in result));
  assert.equal(result.title, 'Mario Kart');
  assert.equal(result.maxParticipants, 8);
  assert.equal(result.registrationClosesAt.getTime(), at('2026-12-11T20:00').getTime());
  assert.equal(result.location, null);
  assert.equal(result.gameMode, 'Best of 3');
});

test('every field has its limit', () => {
  assert.equal(problemOf({ title: '' }), 'title');
  assert.equal(problemOf({ title: 'x'.repeat(121) }), 'title');
  assert.equal(problemOf({ title: 'x'.repeat(120) }), null);
  assert.equal(problemOf({ format: 'swiss' }), 'format');
  for (const value of ['1', '65', '8.5', '', 'acht', null]) assert.equal(problemOf({ maxParticipants: value }), 'max', `${value}`);
  assert.equal(problemOf({ maxParticipants: '2' }), null);
  assert.equal(problemOf({ maxParticipants: '64' }), null);
  assert.equal(problemOf({ startsAt: '' }), 'start');
  assert.equal(problemOf({ registrationClosesAt: 'bald' }), 'deadline');
  assert.equal(problemOf({ registrationClosesAt: '2026-12-11T20:01' }), 'deadline-after-start');
  assert.equal(problemOf({ registrationClosesAt: '2026-12-11T20:00' }), null);
  assert.equal(problemOf({ location: 'x'.repeat(81) }), 'location');
  assert.equal(problemOf({ gameMode: 'x'.repeat(41) }), 'game-mode');
  assert.equal(problemOf({ rules: 'x'.repeat(20_001) }), 'rules');
});

const deadline = at('2026-12-11T18:00').toISOString();
const stateAt = (local: string, cancelledAt: string | null = null) =>
  tournamentState({
    format: 'knockout', startsAt: deadline, registrationClosesAt: deadline, cancelledAt, startedAt: null, finished: false,
  }, at(local).getTime());

test('registration is open until just before the deadline; cancelling wins over everything', () => {
  assert.equal(stateAt('2026-12-11T17:59'), 'open');
  assert.equal(stateAt('2026-12-11T18:00'), 'closed');
  assert.equal(stateAt('2026-12-12T10:00'), 'closed');
  assert.equal(stateAt('2026-12-11T10:00', deadline), 'cancelled');
});

test('a started tournament runs until no match is left, and its places are fixed', () => {
  const course = {
    format: 'knockout' as const, startsAt: deadline, registrationClosesAt: deadline, cancelledAt: null,
    startedAt: deadline, finished: false,
  };
  assert.equal(tournamentState(course, 0), 'running');
  assert.equal(tournamentState({ ...course, finished: true }, 0), 'finished');
  assert.equal(tournamentState({ ...course, cancelledAt: deadline }, 0), 'cancelled');
  const occupancy = { entryCount: 3, maxParticipants: 4 };
  for (const state of ['running', 'finished'] as const) {
    assert.equal(registrationProblem(state, occupancy, false), 'closed');
    assert.equal(withdrawalProblem(state, true), 'closed');
    assert.equal(admissionProblem(state, occupancy, false), 'started');
    assert.equal(canRemoveEntries(state), false);
  }
  assert.equal(canDelete(null), true);
  assert.equal(canDelete(deadline), false, 'also once it was cancelled while running');
  assert.equal(canCancel('running'), true);
  assert.equal(canCancel('finished'), false);
});

const free = { entryCount: 3, maxParticipants: 4 };
const full = { entryCount: 4, maxParticipants: 4 };

test('an account signs up while registration is open and a place is free', () => {
  assert.equal(registrationProblem('open', free, false), null);
  assert.equal(registrationProblem('open', full, false), 'full');
  assert.equal(registrationProblem('open', free, true), 'already');
  assert.equal(registrationProblem('closed', free, false), 'closed');
  assert.equal(registrationProblem('cancelled', free, false), 'cancelled');
});

test('withdrawing ends with the deadline', () => {
  assert.equal(withdrawalProblem('open', true), null);
  assert.equal(withdrawalProblem('open', false), 'not-registered');
  assert.equal(withdrawalProblem('closed', true), 'closed');
  assert.equal(withdrawalProblem('cancelled', true), 'cancelled');
});

test('the leader admits after the deadline but never beyond the maximum', () => {
  assert.equal(admissionProblem('closed', free, false), null);
  assert.equal(admissionProblem('closed', full, false), 'full');
  assert.equal(admissionProblem('open', free, true), 'already');
  assert.equal(admissionProblem('cancelled', free, false), 'cancelled');
  assert.equal(canRemoveEntries('closed'), true);
  assert.equal(canRemoveEntries('cancelled'), false);
});

test('closing and cancelling happen once; the maximum never drops below the entries', () => {
  assert.equal(canCloseRegistration('open'), true);
  assert.equal(canCloseRegistration('closed'), false);
  assert.equal(canCancel('closed'), true);
  assert.equal(canCancel('cancelled'), false);
  assert.equal(maximumIsBelowEntries({ entryCount: 5, maxParticipants: 4 }), true);
  assert.equal(maximumIsBelowEntries(full), false);
});

test('a full tournament says so while registration is open', () => {
  assert.equal(stateLabel('open', free, de).text, 'Anmeldung offen');
  assert.equal(stateLabel('open', free, textsFor('en').tournaments).text, 'Registration open');
  assert.equal(stateLabel('open', full, de).text, 'Voll');
  assert.equal(stateLabel('closed', full, de).text, 'Anmeldung geschlossen');
  assert.equal(stateLabel('cancelled', free, de).text, 'Abgesagt');
});

test('the list is split into sections and leaves empty ones out', () => {
  const tournament = (id: string, closes: string, cancelled = false): TournamentSummary => ({
    id, title: id, format: 'knockout', entryKind: 'solo', startsAt: at(closes).toISOString(), registrationClosesAt: at(closes).toISOString(),
    cancelledAt: cancelled ? deadline : null, startedAt: null, finished: false, maxParticipants: 4, entryCount: 0, joined: false,
  });
  const now = at('2026-12-11T12:00').getTime();
  const list = [tournament('past', '2026-12-11T10:00'), tournament('a', '2026-12-11T14:00', true),
    tournament('later', '2026-12-11T16:00'), tournament('b', '2026-12-12T14:00', true)];
  assert.deepEqual(groupTournaments(list, now, de).map((section) => [section.heading, section.tournaments.map(({ id }) => id)]), [
    ['Anmeldung offen', ['later']], ['Demnächst', ['past']], ['Beendet', ['b', 'a']],
  ]);
  assert.deepEqual(groupTournaments([], now, de), []);
});

test('admins and groups with the right lead tournaments, others do not', () => {
  const account = (isAdminGroup: boolean, grantedActions: string[]) => ({ groups: [{ isAdminGroup, grantedActions }] });
  assert.equal(canManageTournaments(account(true, [])), true);
  assert.equal(canManageTournaments(account(false, ['tournaments.manage'])), true);
  assert.equal(canManageTournaments(account(false, ['schedule.manage'])), false);
  assert.equal(canManageTournaments(null), false);
});

test('each system has its own limits; only a group stage has groups', () => {
  const roundRobin = normalizeTournamentInput({ ...fields, format: 'round_robin', thirdPlace: 'on' });
  assert.ok(!('problem' in roundRobin));
  assert.deepEqual([roundRobin.groupCount, roundRobin.advancing, roundRobin.thirdPlace], [null, null, false]);
  assert.equal(problemOf({ format: 'round_robin', maxParticipants: '2' }), 'max-round-robin');
  assert.equal(problemOf({ format: 'round_robin', maxParticipants: '17' }), 'max-round-robin');

  const grouped = { ...fields, format: 'groups', maxParticipants: '16', groupCount: '4', advancing: '1', thirdPlace: 'on' };
  const result = normalizeTournamentInput(grouped);
  assert.ok(!('problem' in result));
  assert.deepEqual([result.groupCount, result.advancing, result.thirdPlace], [4, 1, true]);
  const two = normalizeTournamentInput({ ...grouped, groupCount: '2' });
  assert.ok(!('problem' in two));
  assert.equal(two.thirdPlace, false, 'two qualified play only the final');
  const problem = (change: Record<string, unknown>) => {
    const entered = normalizeTournamentInput({ ...grouped, ...change });
    return 'problem' in entered ? entered.problem : null;
  };
  assert.equal(problem({ groupCount: '3' }), 'group-count');
  assert.equal(problem({ advancing: '3' }), 'advancing');
  assert.equal(problem({ maxParticipants: '11' }), 'max-groups');
  assert.equal(problem({ maxParticipants: '33' }), 'max-groups');
  assert.equal(problem({ groupCount: '8', maxParticipants: '64' }), null);
});
