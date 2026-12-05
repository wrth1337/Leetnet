import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { defaultGroupColor, groupColors, isGroupColor } from '../../src/domain/group-colors';

test('Only the colours of the palette are accepted.', () => {
  assert.equal(isGroupColor('green'), true);
  assert.equal(isGroupColor(defaultGroupColor), true);
  for (const value of ['Green', '#00ff00', 'black', '', null, undefined, 3]) assert.equal(isGroupColor(value), false);
});

test('The database allows exactly the colours of the palette.', () => {
  const migration = readFileSync(new URL('../../db/migrations/V023__group_color.sql', import.meta.url), 'utf8');
  const allowed = [...migration.match(/CHECK \(color IN \(([^)]*)\)/)![1]!.matchAll(/'([a-z]+)'/g)].map((match) => match[1]);
  assert.deepEqual(allowed, groupColors.map((color) => color.id));
});
