import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rebaseScreenSettings } from '../../src/domain/screen';

test('Saving the own projector settings over newer ones only takes what was changed here.', () => {
  const base = { hidden: ['bar' as const], seconds: '15', pageIds: ['1', '2'] };
  // Own input: polls switched off, page 1 dropped. Meanwhile: bar shown again, another duration, page 3 chosen.
  const mine = { hidden: ['polls' as const, 'bar' as const], seconds: '15', pageIds: ['2'] };
  const theirs = { hidden: [], seconds: '60', pageIds: ['1', '2', '3'] };
  assert.deepEqual(rebaseScreenSettings(mine, base, theirs), { hidden: ['polls'], seconds: '60', pageIds: ['2', '3'] });
});
