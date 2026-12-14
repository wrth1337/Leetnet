import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  admitDownload, isFreeDownload, parseDownloadLimits, shareBandwidth, stalledDownloads,
} from '../../src/domain/download-control';
import { formatDuration } from '../../src/domain/time-format';

const limits = { bandwidthMb: 80, maxPerAccount: 2, freeBelowMb: 50 };

test('Bandwidth is shared evenly, a single download gets all of it.', () => {
  assert.deepEqual(shareBandwidth(900, [1000, 1000, 1000]), [300, 300, 300]);
  assert.deepEqual(shareBandwidth(900, [1000]), [900]);
});

test('What a throttled download does not take goes to the others.', () => {
  assert.deepEqual(shareBandwidth(900, [1000, 100, 1000]), [400, 100, 400]);
  assert.deepEqual(shareBandwidth(900, [0, 1000]), [0, 900]);
  assert.deepEqual(shareBandwidth(900, [100, 200]), [100, 200]);
  assert.deepEqual(shareBandwidth(0, [1000, 1000]), [0, 0]);
  assert.deepEqual(shareBandwidth(900, []), []);
});

test('A slot is freed as soon as a download stalls for the timeout.', () => {
  const downloads = [{ lastProgressAt: 1000 }, { lastProgressAt: 1001 }, { lastProgressAt: 61_000 }];
  assert.deepEqual(stalledDownloads(downloads, 61_000, 60_000), [downloads[0]]);
  assert.deepEqual(stalledDownloads(downloads, 60_999, 60_000), []);
});

test('Above the per-account limit no further download is admitted.', () => {
  assert.equal(admitDownload(1, limits), 'admitted');
  assert.equal(admitDownload(2, limits), 'too-many');
});

test('Only files below the small-file limit run freely.', () => {
  assert.equal(isFreeDownload(49_999_999, limits), true);
  assert.equal(isFreeDownload(50_000_000, limits), false);
  assert.equal(isFreeDownload(0, { ...limits, freeBelowMb: 0 }), false);
});

test('Settings must be integers within their ranges.', () => {
  const input = { bandwidthMb: ' 80 ', maxPerAccount: '2', freeBelowMb: '0' };
  assert.deepEqual(parseDownloadLimits(input), { bandwidthMb: 80, maxPerAccount: 2, freeBelowMb: 0 });
  for (const bandwidthMb of ['0', '-1', '1.5', '1e3', 'viel', '', '10001', null]) {
    assert.equal(parseDownloadLimits({ ...input, bandwidthMb }), null, String(bandwidthMb));
  }
  assert.equal(parseDownloadLimits({ ...input, maxPerAccount: '21' }), null);
});

test('The duration of a download is readable.', () => {
  assert.equal(formatDuration('de', 0), '0 s');
  assert.equal(formatDuration('de', 59.9), '59 s');
  assert.equal(formatDuration('de', 61), '1 Min. 1 s');
  assert.equal(formatDuration('de', 3_900), '1 Std. 5 Min.');
});
