import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatExactBytes, formatFileCount, formatFileSize } from '../../src/domain/file-size';
import {
  formatChatListTime, formatClock, formatDayHeading, formatDuration, formatExactTime, formatProgrammeDay,
  formatRelativeTime, formatServerTime,
} from '../../src/domain/time-format';
import { describeProgress } from '../../src/domain/transfer-progress';

// Friday, December 11, 18:42 in Berlin.
const now = new Date('2026-12-11T17:42:00Z');
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

test('Englisch formatiert Zeiten nach en-US in der Zeitzone der Party.', () => {
  assert.equal(formatClock('en', now), '6:42 PM');
  assert.equal(formatExactTime('en', now), 'December 11, 2026 at 6:42 PM');
  assert.equal(formatProgrammeDay('en', now), 'Friday, December 11');
  assert.equal(formatServerTime('en', now), 'Fri, 12/11 6:42 PM');
  assert.equal(formatServerTime('de', now), 'Fr., 11.12. 18:42');
  assert.equal(formatRelativeTime('en', ago(5).getTime(), now.getTime()), '5 min ago');
  assert.equal(formatRelativeTime('en', ago(24 * 60).getTime(), now.getTime()), '1 day ago');
  assert.equal(formatRelativeTime('en', ago(48 * 60).getTime(), now.getTime()), '2 days ago');
  assert.equal(formatRelativeTime('de', ago(24 * 60).getTime(), now.getTime()), 'vor 1 Tag');
  assert.equal(formatDayHeading('en', now, now), 'Today');
  assert.equal(formatChatListTime('en', ago(24 * 60), now), 'Yesterday');
  assert.equal(formatChatListTime('en', new Date('2026-12-01T08:00:00Z'), now), '12/1');
  assert.equal(formatChatListTime('en', new Date('2025-12-03T08:00:00Z'), now), '12/3/25');
  assert.equal(formatDuration('en', 3_900), '1 hr 5 min');
});

test('Englisch formatiert Größen und Anzahlen nach en-US.', () => {
  assert.equal(formatFileSize('en', 19_800_000_000), '19.8 GB');
  assert.equal(formatFileSize('de', 19_800_000_000), '19,8 GB');
  assert.equal(formatExactBytes('en', 19_812_345_678), '19,812,345,678 bytes');
  assert.equal(formatExactBytes('en', 1), '1 byte');
  assert.equal(formatFileCount('en', 1), '1 file');
  assert.equal(formatFileCount('en', 2), '2 files');
  assert.equal(describeProgress('en', 1_200_000_000, 19_800_000_000, 85_000_000), '1.2 GB of 19.8 GB · 85.0 MB/s · 4 min left');
});
