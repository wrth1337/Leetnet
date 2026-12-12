import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodePageMark, encodePageMark } from '../../src/server/page-marks';

const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

test('a page mark keeps its parts and is safe in a URL', () => {
  const mark = encodePageMark(['name', 'asc', 'Übersicht?&.pdf', 'Übersicht?&.pdf', '7']);
  assert.match(mark, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodePageMark(mark, 5), ['name', 'asc', 'Übersicht?&.pdf', 'Übersicht?&.pdf', '7']);
});

test('anything but a mark with the expected parts is rejected', () => {
  assert.equal(decodePageMark(encodePageMark(['2026-01-01', '7']), 5), null);
  assert.equal(decodePageMark(encoded(['2026-01-01', 7]), 2), null);
  assert.equal(decodePageMark(encoded({ createdAt: '2026-01-01', id: '7' }), 2), null);
  assert.equal(decodePageMark(encoded(null), 2), null);
  assert.equal(decodePageMark('not a mark', 2), null);
});
