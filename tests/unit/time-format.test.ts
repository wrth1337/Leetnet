import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatChatListTime, formatClock, formatDay, formatDayHeading, formatExactTime, formatLongDay, formatRelativeTime,
  formatMessageTime, formatTableTime,
} from '../../src/domain/time-format';

// 23:30 in UTC is already the next day in Berlin.
const lateEvening = new Date('2026-12-02T23:30:00Z');

test('Every purpose has its format, in the Berlin time zone.', () => {
  assert.equal(formatExactTime('de', lateEvening), '3. Dezember 2026 um 00:30');
  assert.equal(formatLongDay('de', lateEvening), '3. Dezember 2026');
  assert.equal(formatDay('de', lateEvening), '03.12.2026');
  assert.equal(formatTableTime('de', lateEvening), '03.12.2026, 00:30');
  assert.equal(formatClock('de', lateEvening), '00:30');
});

test('Summer time shifts the clock by two hours.', () => {
  assert.equal(formatTableTime('de', new Date('2026-07-01T18:17:00Z')), '01.07.2026, 20:17');
});

test('Times of the last week are relative.', () => {
  const now = Date.parse('2026-12-03T12:00:00Z');
  const ago = (minutes: number) => formatRelativeTime('de', now - minutes * 60_000, now);
  assert.equal(ago(-1), 'gerade eben');
  assert.equal(ago(0.9), 'gerade eben');
  assert.equal(ago(5), 'vor 5 Min.');
  assert.equal(ago(59), 'vor 59 Min.');
  assert.equal(ago(60), 'vor 1 Std.');
  assert.equal(ago(24 * 60), 'vor 1 Tag');
  assert.equal(ago(6 * 24 * 60), 'vor 6 Tagen');
  assert.equal(ago(7 * 24 * 60), null);
});

test('"Yesterday" stays right across the change to summer time.', () => {
  const now = new Date('2026-03-29T22:30:00Z');
  assert.equal(formatDayHeading('de', new Date('2026-03-29T10:00:00Z'), now), 'Gestern');
  assert.equal(formatChatListTime('de', new Date('2026-03-28T10:00:00Z'), now), '28.03.');
});

test('A chat message names today and yesterday, older ones their date.', () => {
  const now = new Date('2026-12-03T12:00:00Z');
  assert.equal(formatMessageTime('de', new Date('2026-12-03T09:05:00Z'), now), 'Heute, 10:05');
  assert.equal(formatMessageTime('de', new Date('2026-12-02T09:05:00Z'), now), 'Gestern, 10:05');
  assert.equal(formatMessageTime('de', new Date('2026-11-30T09:05:00Z'), now), '30.11.2026, 10:05');
  assert.equal(formatMessageTime('en', new Date('2026-12-03T09:05:00Z'), now), 'Today, 10:05 AM');
});
