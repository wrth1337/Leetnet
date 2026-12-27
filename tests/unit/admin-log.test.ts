import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatLogTime, logPersonValue, readLogFilter } from '../../src/domain/admin-log';

const read = (query: Record<string, string>) => readLogFilter(new URLSearchParams(query));
const empty = { person: null, kind: null, from: null, until: null, search: null, before: null };

test('The filters of the log are read from the query; times are those of the event and "to" includes its minute.', () => {
  assert.deepEqual(read({}), empty);
  const filter = read({ kind: 'room', from: '2026-12-11T18:00', to: '2026-12-11T18:00', search: ' Tobi ', before: '42' });
  assert.equal(filter.kind, 'room');
  assert.equal(filter.from?.toISOString(), '2026-12-11T17:00:00.000Z');
  assert.equal(filter.until?.toISOString(), '2026-12-11T17:01:00.000Z');
  assert.equal(read({ search: ' Tobi ' }).search, 'Tobi');
  assert.equal(filter.before, '42');
  assert.equal(formatLogTime(new Date('2026-12-11T17:00:05Z')), '2026-12-11 18:00:05');
});

test('A person is an account, a deleted name or nobody; anything else filters nothing.', () => {
  for (const person of [{ kind: 'account', id: '7' }, { kind: 'deleted', name: 'Tobi: id:3' }, { kind: 'none' }] as const) {
    assert.deepEqual(read({ person: logPersonValue(person) }).person, person);
  }
  assert.deepEqual(read({ person: 'id:x', kind: 'nonsense', from: 'gestern', to: '2026-13-01T00:00', before: '-1', search: '  ' }), empty);
});
