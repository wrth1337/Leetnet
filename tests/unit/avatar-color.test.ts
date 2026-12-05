import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avatarColorOf } from '../../src/domain/avatar-color';

test('An account keeps one of four colours that follows from its id.', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(avatarColorOf), [1, 2, 3, 4, 1, 2]);
  // Database ids arrive as strings, also ones beyond the safe integers.
  assert.equal(avatarColorOf('7'), avatarColorOf(7));
  assert.equal(avatarColorOf('9223372036854775807'), 4);
});

test('A non-numeric id still gets a colour in range.', () => {
  const color = avatarColorOf('abc-x');
  assert.ok(color >= 1 && color <= 4);
  assert.equal(avatarColorOf('abc-x'), color);
});
