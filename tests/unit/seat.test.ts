import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountsWithSharedSeat, canChangeSeat, normalizeSeat } from '../../src/domain/seat';

test('A seat is trimmed, an empty one removes it.', () => {
  assert.deepEqual(normalizeSeat('  B12 '), { seat: 'B12' });
  assert.deepEqual(normalizeSeat('Tisch 3/4'), { seat: 'Tisch 3/4' });
  assert.deepEqual(normalizeSeat(''), { seat: null });
  assert.deepEqual(normalizeSeat('   '), { seat: null });
});

test('A seat has at most 20 characters on one line.', () => {
  assert.deepEqual(normalizeSeat(` ${'x'.repeat(20)} `), { seat: 'x'.repeat(20) });
  // Counted like PostgreSQL counts them.
  assert.deepEqual(normalizeSeat('🪑'.repeat(20)), { seat: '🪑'.repeat(20) });
  assert.equal(normalizeSeat('x'.repeat(21)), null);
  assert.equal(normalizeSeat('B\n12'), null);
  assert.equal(normalizeSeat('B\u000012'), null);
  assert.equal(normalizeSeat(null), null);
  assert.equal(normalizeSeat(12), null);
});

test("Everyone changes their own seat, others' only an admin.", () => {
  const participant = { id: '2', groups: [{ isAdminGroup: false, grantedActions: [] }] };
  const admin = { id: '1', groups: [{ isAdminGroup: true, grantedActions: [] }] };
  assert.equal(canChangeSeat(participant, '2'), true);
  assert.equal(canChangeSeat(participant, '3'), false);
  assert.equal(canChangeSeat(admin, '3'), true);
});

test('A seat is duplicate if several active accounts name it, ignoring case.', () => {
  const account = (id: string, seat: string | null, status: 'active' | 'disabled' = 'active') => ({ id, seat, status });
  assert.deepEqual([...accountsWithSharedSeat([
    account('1', 'B12'), account('2', 'b12'), account('3', 'B13'),
    account('4', null), account('5', null),
    account('6', 'C1'), account('7', 'C1', 'disabled'),
  ])].sort(), ['1', '2']);
});
