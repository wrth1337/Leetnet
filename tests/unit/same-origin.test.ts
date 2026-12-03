import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSameOrigin } from '../../src/domain/same-origin';

test('Only the exact protocol, host and port of the request count as the same origin.', () => {
  assert.equal(isSameOrigin('http://lan.local:3000', 'http:', 'lan.local:3000'), true);
  for (const origin of ['http://lan.local:3001', 'http://evil.local:3000', 'https://lan.local:3000', 'null', '', null, undefined]) {
    assert.equal(isSameOrigin(origin, 'http:', 'lan.local:3000'), false, String(origin));
  }
  assert.equal(isSameOrigin('http://', 'http:', ''), false);
  assert.equal(isSameOrigin('http://null', 'http:', null), false);
});
