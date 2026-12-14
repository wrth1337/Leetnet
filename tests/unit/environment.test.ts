import assert from 'node:assert/strict';
import { test } from 'node:test';
import { operatingSetting } from '../../src/server/environment';

test('LEETNET_* wins, otherwise the old LANTERN_* variable applies.', () => {
  const read = (environment: Record<string, string>) => operatingSetting('DB_HOST', environment);
  assert.equal(read({ LEETNET_DB_HOST: 'new', LANTERN_DB_HOST: 'old' }), 'new');
  assert.equal(read({ LANTERN_DB_HOST: 'old' }), 'old');
  // Compose passes an unset variable on as an empty one.
  assert.equal(read({ LEETNET_DB_HOST: '', LANTERN_DB_HOST: 'old' }), 'old');
  assert.equal(read({}), undefined);
  assert.equal(read({ LEETNET_DB_HOST: '' }), undefined);
});
