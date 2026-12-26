import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseVersion } from '../../src/domain/edit-version';

test('A version is a positive whole number sent as text.', () => {
  assert.equal(parseVersion('1'), 1);
  assert.equal(parseVersion('3'), 3);
  for (const wrong of ['0', '-1', '1.5', '01', '', ' 1', null, undefined, 3]) assert.equal(parseVersion(wrong), null);
});
