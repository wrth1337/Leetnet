import assert from 'node:assert/strict';
import test from 'node:test';
import { textsFor } from '../../src/domain/i18n/texts';

import {
  admitMemberProblem, captainActionProblem, dissolveProblem, foundProblem, freeInvitationSlots, inviteProblem, isComplete, joinProblem, leaveProblem,
  losesPlace, normalizeTeamName, teamChangeProblem, teamLineup, teamStatusLabel,
} from '../../src/domain/tournament-teams';
import { normalizeTournamentInput, participantCount } from '../../src/domain/tournaments';

const rules = { teamSize: 3, substitutes: 1 };
const free = { entryCount: 1, maxParticipants: 2 };
const full = { entryCount: 2, maxParticipants: 2 };

test('a team is complete with enough players; further members are substitutes', () => {
  assert.equal(isComplete(2, 3), false);
  assert.equal(isComplete(3, 3), true);
  assert.deepEqual(teamLineup(['a', 'b', 'c', 'd'], 3), { players: ['a', 'b', 'c'], substitutes: ['d'] });
  assert.equal(teamStatusLabel(2, 3, textsFor('de').tournaments), '2 von 3 Spielern · noch nicht angemeldet');
  assert.equal(teamStatusLabel(2, 3, textsFor('en').tournaments), '2 of 3 players · not registered yet');
  assert.equal(teamStatusLabel(4, 3, textsFor('de').tournaments), 'Angemeldet');
});

test('a team loses its place only when it drops below its size', () => {
  assert.equal(losesPlace(3, 3), true);
  // A substitute can go without cost.
  assert.equal(losesPlace(4, 3), false);
  assert.equal(losesPlace(2, 3), false);
});

test('joining the member that would complete a team needs a free place; substitutes do not', () => {
  const open = (memberCount: number) => ({ memberCount, open: true });
  assert.equal(joinProblem('open', full, open(1), rules, false, false), null);
  assert.equal(joinProblem('open', full, open(2), rules, false, false), 'full');
  assert.equal(joinProblem('open', free, open(2), rules, false, false), null);
  // The team already holds its place, so the substitute joins a full tournament.
  assert.equal(joinProblem('open', full, open(3), rules, false, false), null);
  assert.equal(joinProblem('open', free, open(4), rules, false, false), 'team-full');
});

test('joining needs an open registration, an open team or an invitation, and no other team', () => {
  const closedTeam = { memberCount: 1, open: false };
  assert.equal(joinProblem('open', free, closedTeam, rules, false, false), 'invite-only');
  assert.equal(joinProblem('open', free, closedTeam, rules, false, true), null);
  assert.equal(joinProblem('open', free, closedTeam, rules, true, true), 'already');
  assert.equal(joinProblem('closed', free, closedTeam, rules, false, true), 'closed');
  assert.equal(joinProblem('cancelled', free, closedTeam, rules, false, true), 'cancelled');
  assert.equal(foundProblem('open', false), null);
  assert.equal(foundProblem('open', true), 'already');
  assert.equal(foundProblem('closed', false), 'closed');
});

test('the leader completes a team after the deadline but never beyond the maximum', () => {
  assert.equal(admitMemberProblem('closed', free, 2, rules, false, false), null);
  assert.equal(admitMemberProblem('closed', full, 2, rules, false, false), 'full');
  assert.equal(admitMemberProblem('closed', full, 3, rules, false, false), null);
  assert.equal(admitMemberProblem('cancelled', free, 2, rules, false, false), 'cancelled');
});

test('only as many invitations as the team has room for', () => {
  const nobody = { participating: false, invited: false };
  assert.equal(freeInvitationSlots(rules, 1, 2), 1);
  assert.equal(inviteProblem(rules, 1, 2, nobody), null);
  assert.equal(inviteProblem(rules, 1, 3, nobody), 'no-slot');
  assert.equal(inviteProblem(rules, 1, 0, { participating: true, invited: false }), 'already');
  assert.equal(inviteProblem(rules, 1, 1, { participating: false, invited: true }), 'already-invited');
});

test('inviting and opening the team are the captain\'s alone, until the deadline', () => {
  assert.equal(captainActionProblem('open', true), null);
  assert.equal(captainActionProblem('open', false), 'not-captain');
  assert.equal(captainActionProblem('closed', true), 'closed');
  assert.equal(captainActionProblem('cancelled', true), 'cancelled');
  assert.equal(captainActionProblem('running', true), 'closed');
});

test('the captain changes the team until the deadline, the leader until it is cancelled', () => {
  const captain = { captain: true, leader: false };
  const leader = { captain: false, leader: true };
  assert.equal(teamChangeProblem('open', captain), null);
  assert.equal(teamChangeProblem('closed', captain), 'closed');
  assert.equal(teamChangeProblem('closed', leader), null);
  assert.equal(teamChangeProblem('open', { captain: false, leader: false }), 'not-captain');
  assert.equal(teamChangeProblem('cancelled', leader), 'cancelled');
  assert.equal(leaveProblem('open', true, false), null);
  assert.equal(leaveProblem('open', true, true), 'is-captain');
  assert.equal(leaveProblem('open', false, false), 'not-member');
  assert.equal(leaveProblem('closed', true, false), 'closed');
});

test('team names have 2 to 30 characters', () => {
  assert.equal(normalizeTeamName('  Null Pointer '), 'Null Pointer');
  assert.equal(normalizeTeamName('x'), null);
  assert.equal(normalizeTeamName('x'.repeat(31)), null);
  assert.equal(normalizeTeamName(null), null);
});

test('a team tournament needs a team size and the number of substitutes', () => {
  const fields = {
    title: 'CS2', format: 'knockout', maxParticipants: '8', startsAt: '2026-12-11T20:00',
    registrationClosesAt: '', location: '', gameMode: '', rules: '',
  };
  const problemOf = (change: object) => {
    const result = normalizeTournamentInput({ ...fields, entryKind: 'team', teamSize: '5', substitutes: '1', ...change });
    return 'problem' in result ? result.problem : null;
  };
  assert.equal(problemOf({}), null);
  for (const teamSize of ['1', '11', '', null]) assert.equal(problemOf({ teamSize }), 'team-size', `${teamSize}`);
  for (const substitutes of ['4', '-1', '', null]) assert.equal(problemOf({ substitutes }), 'substitutes', `${substitutes}`);
  assert.equal(problemOf({ entryKind: 'duo' }), 'entry-kind');
  // A single tournament ignores both.
  const solo = normalizeTournamentInput({ ...fields, teamSize: '5', substitutes: '1' });
  assert.ok(!('problem' in solo));
  assert.deepEqual([solo.entryKind, solo.teamSize, solo.substitutes], ['solo', null, null]);
  assert.equal(participantCount({ entryCount: 3, maxParticipants: 8, entryKind: 'team' }, textsFor('de').tournaments), '3/8 Teams');
});

test('after the start a member only joins a team that holds a place, which cannot be dissolved', () => {
  const rules = { teamSize: 3, substitutes: 1 };
  const occupancy = { entryCount: 4, maxParticipants: 4 };
  assert.equal(admitMemberProblem('running', occupancy, 2, rules, false, true), null);
  assert.equal(admitMemberProblem('running', occupancy, 4, rules, false, true), 'team-full');
  assert.equal(admitMemberProblem('running', occupancy, 2, rules, false, false), 'started');
  assert.equal(dissolveProblem('running', true), 'started');
  assert.equal(dissolveProblem('running', false), null);
  assert.equal(dissolveProblem('closed', true), null);
});
