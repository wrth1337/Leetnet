import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  admitDownload, isFreeDownload, parseDownloadLimits, shareBandwidth, stalledDownloads,
} from '../../src/domain/download-control';
import { formatDuration } from '../../src/domain/time-format';

const limits = { bandwidthMb: 80, maxPerAccount: 2, freeBelowMb: 50 };

test('Die Bandbreite wird gleichmäßig geteilt, ein einzelner Download bekommt alles.', () => {
  assert.deepEqual(shareBandwidth(900, [1000, 1000, 1000]), [300, 300, 300]);
  assert.deepEqual(shareBandwidth(900, [1000]), [900]);
});

test('Was ein gebremster Download nicht abnimmt, geht an die anderen.', () => {
  assert.deepEqual(shareBandwidth(900, [1000, 100, 1000]), [400, 100, 400]);
  assert.deepEqual(shareBandwidth(900, [0, 1000]), [0, 900]);
  assert.deepEqual(shareBandwidth(900, [100, 200]), [100, 200]);
  assert.deepEqual(shareBandwidth(0, [1000, 1000]), [0, 0]);
  assert.deepEqual(shareBandwidth(900, []), []);
});

test('Ein Platz wird frei, sobald ein Download die Frist lang stillsteht.', () => {
  const downloads = [{ lastProgressAt: 1000 }, { lastProgressAt: 1001 }, { lastProgressAt: 61_000 }];
  assert.deepEqual(stalledDownloads(downloads, 61_000, 60_000), [downloads[0]]);
  assert.deepEqual(stalledDownloads(downloads, 60_999, 60_000), []);
});

test('Über der Grenze je Konto wird kein weiterer Download zugelassen.', () => {
  assert.equal(admitDownload(1, limits), 'admitted');
  assert.equal(admitDownload(2, limits), 'too-many');
});

test('Nur Dateien unter der Grenze für kleine Dateien laufen frei.', () => {
  assert.equal(isFreeDownload(49_999_999, limits), true);
  assert.equal(isFreeDownload(50_000_000, limits), false);
  assert.equal(isFreeDownload(0, { ...limits, freeBelowMb: 0 }), false);
});

test('Einstellungen müssen ganze Zahlen innerhalb ihrer Bereiche sein.', () => {
  const input = { bandwidthMb: ' 80 ', maxPerAccount: '2', freeBelowMb: '0' };
  assert.deepEqual(parseDownloadLimits(input), { bandwidthMb: 80, maxPerAccount: 2, freeBelowMb: 0 });
  for (const bandwidthMb of ['0', '-1', '1.5', '1e3', 'viel', '', '10001', null]) {
    assert.equal(parseDownloadLimits({ ...input, bandwidthMb }), null, String(bandwidthMb));
  }
  assert.equal(parseDownloadLimits({ ...input, maxPerAccount: '21' }), null);
});

test('Die Dauer eines Downloads ist lesbar.', () => {
  assert.equal(formatDuration('de', 0), '0 s');
  assert.equal(formatDuration('de', 59.9), '59 s');
  assert.equal(formatDuration('de', 61), '1 Min. 1 s');
  assert.equal(formatDuration('de', 3_900), '1 Std. 5 Min.');
});
