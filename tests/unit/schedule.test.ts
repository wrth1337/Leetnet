import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canManageSchedule, formatScheduleTime, groupScheduleByDay, normalizeScheduleInput, parseBerlinLocalTime,
  toBerlinLocalInput, type ScheduleItem,
} from '../../src/domain/schedule';

// Times are written as the wall clock in Berlin, which is what the programme shows.
const at = (local: string) => parseBerlinLocalTime(local)!;
const item = (id: string, start: string, end: string | null = null): ScheduleItem => ({
  id, title: `Punkt ${id}`, startsAt: at(start).toISOString(),
  endsAt: end ? at(end).toISOString() : null, location: null, description: '',
});
const states = (items: ScheduleItem[], now: string) =>
  groupScheduleByDay('de', items, at(now).getTime()).flatMap((day) => day.items.map((entry) => entry.state));

test('items are grouped under the day on which they start in Berlin', () => {
  const days = groupScheduleByDay('de', [
    item('1', '2026-12-11T18:00', '2026-12-11T19:00'),
    item('2', '2026-12-11T23:30', '2026-12-12T02:00'),
    item('3', '2026-12-12T00:15'),
  ], at('2026-12-11T12:00').getTime());
  assert.deepEqual(days.map((day) => [day.heading, day.items.map((entry) => entry.id)]), [
    ['Freitag, 11. Dezember', ['1', '2']],
    ['Samstag, 12. Dezember', ['3']],
  ]);
});

test('an item runs from its start until just before its end', () => {
  const items = [item('1', '2026-12-11T18:00', '2026-12-11T19:00')];
  assert.deepEqual(states(items, '2026-12-11T17:59'), ['upcoming']);
  assert.deepEqual(states(items, '2026-12-11T18:00'), ['running']);
  assert.deepEqual(states(items, '2026-12-11T18:59'), ['running']);
  assert.deepEqual(states(items, '2026-12-11T19:00'), ['past']);
});

test('an item that runs past midnight is still running the next day', () => {
  const items = [item('1', '2026-12-11T22:00', '2026-12-12T02:00')];
  assert.deepEqual(states(items, '2026-12-12T00:30'), ['running']);
  assert.deepEqual(states(items, '2026-12-12T02:00'), ['past']);
});

test('an item without an end runs until the next one starts', () => {
  // The two items at 18:00 do not cut each other off.
  const items = [item('1', '2026-12-11T18:00'), item('2', '2026-12-11T18:00'), item('3', '2026-12-11T19:30')];
  assert.deepEqual(states(items, '2026-12-11T19:29'), ['running', 'running', 'upcoming']);
  assert.deepEqual(states(items, '2026-12-11T19:30'), ['past', 'past', 'running']);
});

test('an item without an end is over after four hours at the latest', () => {
  const items = [item('1', '2026-12-11T22:00'), item('2', '2026-12-12T10:00')];
  assert.deepEqual(states(items, '2026-12-12T01:59'), ['running', 'upcoming']);
  assert.deepEqual(states(items, '2026-12-12T02:00'), ['past', 'upcoming']);
});

test('the time of an item names the day of an end after midnight', () => {
  assert.equal(formatScheduleTime('de', at('2026-12-11T18:30'), null), '18:30');
  assert.equal(formatScheduleTime('de', at('2026-12-11T18:30'), at('2026-12-11T20:00')), '18:30–20:00');
  assert.equal(formatScheduleTime('de', at('2026-12-11T22:00'), at('2026-12-12T02:00')), '22:00 – Sa. 02:00');
});

test('entered times are the wall clock in Berlin, in winter and in summer', () => {
  assert.equal(at('2026-12-11T18:30').toISOString(), '2026-12-11T17:30:00.000Z');
  assert.equal(at('2026-07-11T18:30').toISOString(), '2026-07-11T16:30:00.000Z');
  assert.equal(toBerlinLocalInput(new Date('2026-12-11T23:30:00Z')), '2026-12-12T00:30');
});

test('a date or time that does not exist is rejected', () => {
  // The last one falls into the hour that the change to summer time skips.
  for (const value of ['2026-02-30T10:00', '2026-12-11T24:00', '11.12.2026 18:00', '', null, '2026-03-29T02:30']) {
    assert.equal(parseBerlinLocalTime(value), null, String(value));
  }
});

const fields = {
  title: '  Pizza  ', startsAt: '2026-12-11T18:00', endsAt: '', location: ' ', description: 'Mit **Salat**.\r\n',
};

test('input is trimmed and empty optional fields are stored as nothing', () => {
  assert.deepEqual(normalizeScheduleInput(fields), {
    title: 'Pizza', startsAt: at('2026-12-11T18:00'), endsAt: null, location: null, description: 'Mit **Salat**.',
  });
  // An end at the start itself is allowed.
  const instant = normalizeScheduleInput({ ...fields, endsAt: '2026-12-11T18:00' });
  assert.ok('title' in instant);
});

test('input outside the limits names the field at fault', () => {
  const problem = (change: Partial<Record<keyof typeof fields, unknown>>) => {
    const result = normalizeScheduleInput({ ...fields, ...change });
    return 'problem' in result ? result.problem : null;
  };
  assert.equal(problem({ title: '   ' }), 'title');
  assert.equal(problem({ title: 'x'.repeat(121) }), 'title');
  assert.equal(problem({ startsAt: '' }), 'start');
  assert.equal(problem({ endsAt: 'bald' }), 'end');
  assert.equal(problem({ endsAt: '2026-12-11T17:59' }), 'end-before-start');
  assert.equal(problem({ location: 'x'.repeat(81) }), 'location');
  assert.equal(problem({ description: 'x'.repeat(2001) }), 'description');
});

test('maintaining the programme needs the right or the admin group', () => {
  const member = (grantedActions: string[], isAdminGroup = false) => ({
    status: 'active' as const, groups: [{ id: '1', isAdminGroup, grantedActions }],
  });
  assert.equal(canManageSchedule(member(['schedule.manage'])), true);
  assert.equal(canManageSchedule(member([], true)), true);
  assert.equal(canManageSchedule(member(['announcements.publish'])), false);
});
