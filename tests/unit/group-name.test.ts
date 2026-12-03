import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maximumGroupNameLength, normalizeGroupName } from '../../src/domain/group-name';

test('Group names are trimmed and limited', () => {
  assert.equal(normalizeGroupName('  Küche '), 'Küche');
  assert.equal(normalizeGroupName('   '), null);
  assert.equal(normalizeGroupName(42), null);
  assert.equal(normalizeGroupName('a\0b'), null);
  assert.equal(normalizeGroupName('x'.repeat(maximumGroupNameLength)), 'x'.repeat(maximumGroupNameLength));
  assert.equal(normalizeGroupName('x'.repeat(maximumGroupNameLength + 1)), null);
});
