import assert from 'node:assert/strict';
import test from 'node:test';

import { homeProgramme, groupScheduleByDay, inScheduleOrder, parseBerlinLocalTime, type ScheduleItem } from '../../src/domain/schedule';
import { ownGames, profileTournaments, type Participation } from '../../src/domain/tournament-participation';
import { tournamentScheduleItems, tournamentsOfDay, type ProgrammeTournament } from '../../src/domain/tournament-programme';
import type { Competitor, TournamentMatch } from '../../src/domain/tournaments';
import { textsFor } from '../../src/domain/i18n/texts';

const texts = textsFor('de').tournaments;

// Times are written as the wall clock in Berlin.
const at = (local: string) => parseBerlinLocalTime(local)!.toISOString();
const time = (local: string) => Date.parse(at(local));

const programmed = (changes: Partial<ProgrammeTournament> = {}): ProgrammeTournament => ({
  id: '1', title: 'Kicker', format: 'knockout', groupCount: null, advancing: null, thirdPlace: false,
  startsAt: at('2026-12-11T14:00'), location: 'Foyer', maxParticipants: 8, entryCount: 0, startedAt: null,
  cancelledAt: null, finished: false, roundTimes: { semifinal: at('2026-12-11T16:00'), final: at('2026-12-11T22:00') },
  ...changes,
});
const planned = (id: string, start: string): ScheduleItem =>
  ({ id, title: id, startsAt: at(start), endsAt: null, location: null, description: '' });
const states = (items: ScheduleItem[], now: string) => Object.fromEntries(
  groupScheduleByDay('de', inScheduleOrder(items), time(now)).flatMap((day) => day.items.map((item) => [item.title, item.state])),
);

test('a tournament appears with its start and every further round that has a time', () => {
  assert.deepEqual(tournamentScheduleItems([programmed()], texts).map((item) => [item.title, item.startsAt, item.location]), [
    ['Kicker', at('2026-12-11T14:00'), 'Foyer'],
    ['Kicker · Halbfinale', at('2026-12-11T16:00'), 'Foyer'],
    ['Kicker · Finale', at('2026-12-11T22:00'), 'Foyer'],
  ]);
  // Started with two entries there is only the final, which begins with the tournament.
  assert.deepEqual(tournamentScheduleItems([programmed({ startedAt: at('2026-12-11T14:00'), entryCount: 2 })], texts)
    .map((item) => item.title), ['Kicker']);
  assert.deepEqual(tournamentScheduleItems([programmed({ cancelledAt: at('2026-12-11T10:00') })], texts), []);
});

test('tournaments and the programme of the organisers do not end each other', () => {
  const items = [
    ...tournamentScheduleItems([programmed()], texts),
    ...tournamentScheduleItems([programmed({ id: '2', title: 'Schach', startsAt: at('2026-12-11T14:15'), roundTimes: {} })], texts),
    planned('Pizza', '2026-12-11T14:30'),
    planned('Quiz', '2026-12-11T13:00'),
  ];
  assert.deepEqual(states(items, '2026-12-11T15:00'), {
    // The start of the tournament at 14:00 does not end the quiz, the pizza does.
    Quiz: 'past', Kicker: 'running', Schach: 'running', Pizza: 'running',
    'Kicker · Halbfinale': 'upcoming', 'Kicker · Finale': 'upcoming',
  });
  assert.equal(states(items, '2026-12-11T14:10').Quiz, 'running');
  // The next round of the same tournament ends the one before, and four hours end any.
  const later = states(items, '2026-12-11T16:30');
  assert.deepEqual([later.Kicker, later['Kicker · Halbfinale'], later.Schach], ['past', 'running', 'running']);
  assert.equal(states(items, '2026-12-11T18:15').Schach, 'past');
});

test('the tournaments of a day are bundled per tournament', () => {
  const items = inScheduleOrder([
    ...tournamentScheduleItems([programmed()], texts),
    ...tournamentScheduleItems([programmed({ id: '2', title: 'Schach', startsAt: at('2026-12-11T15:00'), roundTimes: {} })], texts),
    planned('Pizza', '2026-12-11T14:30'),
  ]);
  const [day] = groupScheduleByDay('de', items, time('2026-12-11T16:30'));
  assert.deepEqual(tournamentsOfDay(day!.items, texts).map((tournament) =>
    [tournament.title, tournament.state, tournament.times.map((entry) => `${entry.label} ${entry.state}`)]), [
    ['Kicker', 'running', ['Beginn past', 'Halbfinale running', 'Finale upcoming']],
    ['Schach', 'running', ['Beginn running']],
  ]);
});

test('the home page shows what runs, what comes next and what is left of today', () => {
  const items = inScheduleOrder([
    planned('Aufbau', '2026-12-11T08:00'),
    planned('Nachtlauf', '2026-12-10T23:00'),
    planned('Frühstück', '2026-12-11T09:30'),
    planned('Pizza', '2026-12-11T20:00'),
    planned('Brunch', '2026-12-12T11:00'),
  ]);
  const titles = (now: string) => {
    const { running, next, today } = homeProgramme(items, time(now));
    return { running: running.map((item) => item.title), next: next?.title ?? null, today: today.map((item) => item.title) };
  };
  // What is over is gone; tomorrow is not part of today, but can be what comes next.
  assert.deepEqual(titles('2026-12-11T09:45'), {
    running: ['Frühstück'], next: 'Pizza', today: ['Frühstück', 'Pizza'],
  });
  assert.deepEqual(titles('2026-12-12T00:30'), { running: [], next: 'Brunch', today: ['Brunch'] });
  assert.deepEqual(titles('2026-12-12T20:00'), { running: [], next: null, today: [] });
});

test('everything of a finished tournament is over', () => {
  const items = tournamentScheduleItems([programmed({ finished: true, startedAt: at('2026-12-11T14:00'), entryCount: 8 })], texts);
  assert.deepEqual(Object.values(states(items, '2026-12-11T15:00')), ['past', 'past', 'past']);
});

const competitor = (entryId: string, name: string, mine = false): Competitor => ({
  entryId, name, mine, actorId: `account-${entryId}`, withdrawn: false, withdrawnInGroups: false, group: 1,
  seed: Number(entryId), members: [],
});
const match = (id: string, round: number, position: number, home: string, away: string, changes: Partial<TournamentMatch> = {}): TournamentMatch => ({
  id, round, position, thirdPlace: false, group: 1, homeEntryId: home, awayEntryId: away, homeScore: null,
  awayScore: null, walkover: null, report: null, decidedAt: null, decidedBy: null, ...changes,
});
const reportedBy = (side: 'home' | 'away') => ({
  side, reporter: { id: 'x', nickname: 'x' }, homeScore: 2, awayScore: 1, revision: 1,
  reportedAt: at('2026-12-11T15:00'), dispute: null,
});
const participation = (changes: Partial<Participation> = {}): Participation => ({
  id: '1', title: 'Liga', format: 'round_robin', entryKind: 'solo', startsAt: at('2026-12-11T14:00'),
  registrationClosesAt: at('2026-12-11T13:00'), cancelledAt: null, startedAt: at('2026-12-11T14:00'), finished: false,
  maxParticipants: 4, entryCount: 4, groupCount: null, advancing: null, knockoutStartedAt: null,
  roundTimes: { matchday_2: at('2026-12-11T18:00') },
  competitors: [competitor('1', 'Anna', true), competitor('2', 'Ben'), competitor('3', 'Cleo'), competitor('4', 'Dora')],
  matches: [
    match('10', 1, 0, '1', '4'), match('11', 2, 0, '1', '3'), match('12', 3, 0, '1', '2'), match('13', 1, 1, '2', '3'),
  ],
  scoring: null, attempts: [], teamName: null, ...changes,
});
const upcoming = participation({
  id: '2', title: 'Schach', startsAt: at('2026-12-11T17:00'), registrationClosesAt: at('2026-12-11T16:00'),
  startedAt: null, matches: [],
});
const games = (list: Participation[], now = '2026-12-11T15:00') => ownGames(list, 'account-1', time(now), texts)
  .map((game) => [game.tournamentTitle, game.match?.opponent ?? null, game.startsAt, game.match?.action === 'confirm']);

test('the own games come by their start, rounds without a time last, three at most', () => {
  assert.deepEqual(games([participation(), upcoming]), [
    ['Liga', 'Dora', at('2026-12-11T14:00'), false],
    // A tournament that has not started stands for itself.
    ['Schach', null, at('2026-12-11T17:00'), false],
    ['Liga', 'Cleo', at('2026-12-11T18:00'), false],
  ]);
});

test('a result that waits for a confirmation comes first, but not the own report', () => {
  const waiting = participation({
    matches: [match('10', 1, 0, '1', '4', { report: reportedBy('home') }), match('12', 3, 0, '1', '2', { report: reportedBy('away') })],
  });
  assert.deepEqual(games([upcoming, waiting]), [
    ['Liga', 'Ben', null, true],
    ['Liga', 'Dora', at('2026-12-11T14:00'), false],
    ['Schach', null, at('2026-12-11T17:00'), false],
  ]);
});

test('nothing is ahead after the last match, a drop-out, the end or the cancellation', () => {
  const played = participation({ matches: [match('10', 1, 0, '1', '4', { homeScore: 2, awayScore: 0 })] });
  const dropped = participation({ competitors: [{ ...competitor('1', 'Anna', true), withdrawn: true }] });
  const spectator = participation({ competitors: [competitor('1', 'Anna')] });
  assert.deepEqual(games([
    played, dropped, spectator, participation({ finished: true }), participation({ cancelledAt: at('2026-12-11T14:30') }),
  ]), []);
});

test('a leaderboard is ahead only until it begins', () => {
  const jenga = participation({ title: 'Jenga', format: 'leaderboard', startedAt: null, matches: [], scoring: 'points' });
  assert.equal(games([jenga], '2026-12-11T13:00').length, 1);
  assert.equal(games([jenga], '2026-12-11T15:00').length, 0);
});

test('the profile lists the latest tournament first, with the place once it is settled', () => {
  const finished = participation({
    finished: true,
    matches: [match('10', 1, 0, '1', '4', { homeScore: 2, awayScore: 0 })],
  });
  const cancelled = participation({
    id: '3', title: 'Abbruch', startsAt: at('2026-12-10T14:00'), cancelledAt: at('2026-12-10T15:00'),
  });
  assert.deepEqual(
    profileTournaments([cancelled, finished, { ...upcoming, teamName: 'Null Pointer' }], time('2026-12-11T15:00'), texts)
      .map((entry) => [entry.title, entry.teamName, entry.status.text]),
    [['Schach', 'Null Pointer', 'Voll'], ['Liga', null, '1. Platz'], ['Abbruch', null, 'Abgesagt']],
  );
});
