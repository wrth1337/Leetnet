import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeCategory, type CatalogFile } from '../../src/domain/file-catalog';
import { formatExactBytes } from '../../src/domain/file-size';
import { describeProgress } from '../../src/domain/transfer-progress';

test('Die Fortschrittszeile nennt Stand, Geschwindigkeit und Restzeit, soweit bekannt.', () => {
  assert.equal(describeProgress('de', 0, 0, null), '0 B von 0 B');
  assert.equal(describeProgress('de', 0, 19_800_000_000, 0), '0 B von 19,8 GB');
  assert.equal(describeProgress('de', 1_200_000_000, 19_800_000_000, 85_000_000), '1,2 GB von 19,8 GB · 85,0 MB/s · noch 4 Min.');
  assert.equal(describeProgress('de', 500, 1000, 400), '500 B von 1,0 KB · 400 B/s · noch 2 s');
  assert.equal(describeProgress('de', 0, 7_200_000_000, 1_000_000), '0 B von 7,2 GB · 1,0 MB/s · noch 2 Std.');
  assert.equal(describeProgress('de', 0, 5_400_000_000, 1_000_000), '0 B von 5,4 GB · 1,0 MB/s · noch 1 Std. 30 Min.');
  assert.equal(describeProgress('de', 1000, 1000, 400), '1,0 KB von 1,0 KB · 400 B/s');
});

test('Anzahl und Gesamtgröße einer Kategorie leiten sich aus ihren Dateien ab.', () => {
  const file = (id: string, categoryId: string, sizeBytes: number): CatalogFile =>
    ({ id, categoryId, sizeBytes, name: id, uploaderId: '1', uploader: 'Olga', uploadedAt: '', uploadedAtExact: '', mayChange: false, preview: false });
  const files = [file('1', '1', 10), file('2', '2', 100), file('3', '1', 5)];
  assert.deepEqual(summarizeCategory(files, '1'), { fileCount: 2, totalBytes: 15 });
  assert.deepEqual(summarizeCategory(files, '3'), { fileCount: 0, totalBytes: 0 });
  assert.equal(formatExactBytes('de', 19_812_345_678), '19.812.345.678 Bytes');
  assert.equal(formatExactBytes('de', 1), '1 Byte');
});
