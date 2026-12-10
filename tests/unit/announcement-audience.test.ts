import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audienceFilter, audienceInput } from '../../src/domain/audience';

const group = (id: string, isAdminGroup = false) => ({ id, isAdminGroup });

test('an admin sees every announcement', () => {
  assert.deepEqual(audienceFilter({ id: '1', groups: [group('1', true)] }), { all: true });
});

test('everyone else sees as themselves and through their groups; a second group keeps what the first lost', () => {
  assert.deepEqual(audienceFilter({ id: 7, groups: [group('2'), group('3')] }), { all: false, accountId: '7', groupIds: ['2', '3'] });
  assert.deepEqual(audienceFilter({ id: 7, groups: [group('3')] }), { all: false, accountId: '7', groupIds: ['3'] });
});

test('"visible to": unchanged, everyone, or at least one existing-looking group', () => {
  assert.equal(audienceInput(undefined, []), undefined);
  assert.deepEqual(audienceInput('all', ['2']), []);
  assert.deepEqual(audienceInput('groups', ['2', '2']), ['2']);
  assert.equal(audienceInput('groups', []), 'no-groups');
  assert.equal(audienceInput('groups', ['x']), 'unknown-group');
  assert.equal(audienceInput('nobody', []), 'invalid-audience');
});
