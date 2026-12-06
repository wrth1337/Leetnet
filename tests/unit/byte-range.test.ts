import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseByteRange } from '../../src/domain/byte-range';

const cases: [string | null, number, ReturnType<typeof parseByteRange>][] = [
  ['bytes=0-99', 1000, { start: 0, end: 99 }],
  ['bytes=500-', 1000, { start: 500, end: 999 }],
  ['bytes=-100', 1000, { start: 900, end: 999 }],
  ['bytes=-5000', 1000, { start: 0, end: 999 }],
  ['bytes=900-5000', 1000, { start: 900, end: 999 }],
  ['bytes=999-999', 1000, { start: 999, end: 999 }],
  ['bytes=1000-', 1000, 'unsatisfiable'],
  ['bytes=-0', 1000, 'unsatisfiable'],
  ['bytes=0-', 0, 'unsatisfiable'],
  ['bytes=-1', 0, 'unsatisfiable'],
  // Ignored: the whole file is sent.
  [null, 1000, null],
  ['bytes=5-1', 1000, null],
  ['bytes=-', 1000, null],
  ['bytes=0-1,5-6', 1000, null],
  ['items=0-1', 1000, null],
  ['bytes=a-b', 1000, null],
];

for (const [header, size, expected] of cases) {
  test(`${header} of ${size} bytes`, () => assert.deepEqual(parseByteRange(header, size), expected));
}
