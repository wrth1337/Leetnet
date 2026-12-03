import assert from 'node:assert/strict';
import { test } from 'node:test';
import { admitEvent } from '../../src/domain/rate-limit';

const rule = { limit: 2, windowMs: 1000 };

test('A window admits as many events as its limit and no more.', () => {
  assert.deepEqual(admitEvent([], 0, rule), [0]);
  assert.deepEqual(admitEvent([0], 10, rule), [0, 10]);
  assert.equal(admitEvent([0, 10], 999, rule), null);
});

test('An event leaves the window exactly after its length and frees one place.', () => {
  assert.deepEqual(admitEvent([0, 10], 1000, rule), [10, 1000]);
  assert.equal(admitEvent([10, 1000], 1009, rule), null);
});
