import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultBodyBytes, requestBodyLimit, smallBodyBytes } from '../../src/domain/request-size';

const chunkBytes = 16 * 1024 * 1024;

const cases: [string, string, number][] = [
  ['POST', '/login', smallBodyBytes],
  ['POST', '/login?next=%2Ffiles', smallBodyBytes],
  ['POST', '/language', smallBodyBytes],
  ['POST', '/loginx', defaultBodyBytes],
  ['POST', '/admin/api/participants/import', defaultBodyBytes],
  ['PATCH', '/files/uploads/abc', chunkBytes],
  ['POST', '/files/uploads/abc', defaultBodyBytes],
  ['PATCH', '/files/uploads', defaultBodyBytes],
  ['PATCH', '/files/uploads/abc/complete', defaultBodyBytes],
];

test('Die Grenze hängt von Pfad und Methode ab.', () => {
  for (const [method, url, limit] of cases) assert.equal(requestBodyLimit({ method, url }, chunkBytes), limit, `${method} ${url}`);
});
