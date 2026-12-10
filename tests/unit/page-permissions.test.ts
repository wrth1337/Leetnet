import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageReadersInput, pageReadFilter } from '../../src/domain/page-permissions';

const group = (id: string, isAdminGroup = false) => ({ id, isAdminGroup });

test('an admin reads every page', () => {
  assert.deepEqual(pageReadFilter({ id: '1', groups: [group('1', true), group('2')] }), { all: true });
});

test('everyone else reads as themselves and through their groups only', () => {
  assert.deepEqual(pageReadFilter({ id: 7, groups: [group('2'), group('3')] }), { all: false, accountId: '7', groupIds: ['2', '3'] });
  assert.deepEqual(pageReadFilter({ id: '7', groups: [] }), { all: false, accountId: '7', groupIds: [] });
});

test('leaving one group keeps what the other still grants', () => {
  assert.deepEqual(pageReadFilter({ id: '7', groups: [group('3')] }), { all: false, accountId: '7', groupIds: ['3'] });
});

test('the form choice: unchanged, everyone, or a list of groups without duplicates', () => {
  assert.equal(pageReadersInput(undefined, []), undefined);
  assert.equal(pageReadersInput(null, []), undefined);
  assert.deepEqual(pageReadersInput('all', ['2']), []);
  assert.deepEqual(pageReadersInput('groups', ['2', '3', '2']), ['2', '3']);
});

test('a restriction without a group, with a malformed id or with an unknown mode is rejected', () => {
  assert.equal(pageReadersInput('groups', []), 'no-groups');
  assert.equal(pageReadersInput('groups', ['2', 'abc']), 'unknown-group');
  assert.equal(pageReadersInput('none', ['2']), 'invalid-audience');
});
