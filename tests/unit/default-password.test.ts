import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateDefaultPassword } from '../../src/server/accounts/default-password';

test('The standard password combines two capitalized words and a four-digit number.', () => {
  const choices = [0, 1, 2026];
  const ranges: Array<[number, number]> = [];
  const password = generateDefaultPassword((minimum, maximumExclusive) => {
    ranges.push([minimum, maximumExclusive]);
    const choice = choices.shift();
    if (choice === undefined) throw new Error('Unexpected random draw.');
    return choice;
  });

  assert.equal(password, 'AbendAdler2026');
  assert.match(password, /^[A-Z][a-z]+[A-Z][a-z]+\d{4}$/);
  assert.equal(ranges.length, 3);
  assert.equal(ranges[0]?.[0], 0);
  assert.ok((ranges[0]?.[1] ?? 0) > 1);
  assert.deepEqual(ranges[1], ranges[0]);
  assert.deepEqual(ranges[2], [1000, 10_000]);
  assert.deepEqual(choices, []);
});
