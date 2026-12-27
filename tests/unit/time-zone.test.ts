import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { parseLocalTime, toLocalInput } from '../../src/domain/schedule';
import { calendarDayKey, formatClock, formatDayHeading, formatTableTime } from '../../src/domain/time-format';
import { defaultTimeZone, eventTimeZone, normalizeTimeZone, timeZoneChoices, applyTimeZone } from '../../src/domain/time-zone';

afterEach(() => applyTimeZone(defaultTimeZone));

const utc = (time: Date | null) => time?.toISOString();

test('Without a setting the event is in Europe/Berlin.', () => {
  assert.equal(eventTimeZone(), 'Europe/Berlin');
});

test('Entered and shown times follow the change to and from summer time in Berlin.', () => {
  // 2026-03-29: 2:00 jumps to 3:00.
  assert.equal(utc(parseLocalTime('2026-03-29T01:30')), '2026-03-29T00:30:00.000Z');
  assert.equal(parseLocalTime('2026-03-29T02:30'), null);
  assert.equal(utc(parseLocalTime('2026-03-29T03:30')), '2026-03-29T01:30:00.000Z');
  assert.equal(formatClock('de', new Date('2026-03-29T00:59:00Z')), '01:59');
  assert.equal(formatClock('de', new Date('2026-03-29T01:00:00Z')), '03:00');
  // 2026-10-25: 3:00 falls back to 2:00.
  assert.equal(formatClock('de', new Date('2026-10-25T00:30:00Z')), '02:30');
  assert.equal(formatClock('de', new Date('2026-10-25T01:30:00Z')), '02:30');
  assert.equal(toLocalInput(parseLocalTime('2026-10-25T03:30')!), '2026-10-25T03:30');
});

test('A second time zone applies to everything that shows, groups or reads a time.', () => {
  const time = new Date('2026-12-11T23:30:00Z');
  // The same process formats in Berlin first: nothing may be kept from that.
  assert.equal(formatTableTime('de', time), '12.12.2026, 00:30');
  assert.equal(calendarDayKey(time), '2026-12-12');
  assert.equal(toLocalInput(time), '2026-12-12T00:30');

  applyTimeZone('America/New_York');
  assert.equal(formatTableTime('de', time), '11.12.2026, 18:30');
  assert.equal(calendarDayKey(time), '2026-12-11');
  assert.equal(toLocalInput(time), '2026-12-11T18:30');
  assert.equal(utc(parseLocalTime('2026-12-11T18:30')), '2026-12-11T23:30:00.000Z');
  assert.equal(formatDayHeading('de', time, new Date('2026-12-12T04:00:00Z')), 'Heute');
  // Its own change to summer time, three weeks before the European one.
  assert.equal(parseLocalTime('2026-03-08T02:30'), null);
});

test('Half hours and summer time south of the equator work.', () => {
  applyTimeZone('Australia/Adelaide');
  assert.equal(utc(parseLocalTime('2026-12-11T18:30')), '2026-12-11T08:00:00.000Z');
  assert.equal(utc(parseLocalTime('2026-07-11T18:30')), '2026-07-11T09:00:00.000Z');
});

test('Only IANA names are time zones.', () => {
  assert.equal(normalizeTimeZone(' Europe/Vienna '), 'Europe/Vienna');
  assert.equal(normalizeTimeZone('europe/vienna'), 'Europe/Vienna');
  assert.equal(normalizeTimeZone('UTC'), 'UTC');
  for (const value of ['', 'Mars/Olympus', '+01:00', 'Europe/Berlin; DROP', 'x'.repeat(65), null, 1]) {
    assert.equal(normalizeTimeZone(value), null, String(value));
  }
  const choices = timeZoneChoices('Europe/Berlin');
  assert.ok(choices.includes('Europe/Berlin') && choices.includes('UTC'));
  assert.equal(new Set(choices).size, choices.length);
});
