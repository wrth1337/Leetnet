import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountsWithSharedSeat, canChangeSeat, normalizeSeat } from '../../src/domain/seat';

test('Ein Platz wird getrimmt, ein leerer entfernt ihn.', () => {
  assert.deepEqual(normalizeSeat('  B12 '), { seat: 'B12' });
  assert.deepEqual(normalizeSeat('Tisch 3/4'), { seat: 'Tisch 3/4' });
  assert.deepEqual(normalizeSeat(''), { seat: null });
  assert.deepEqual(normalizeSeat('   '), { seat: null });
});

test('Ein Platz hat höchstens 20 Zeichen in einer Zeile.', () => {
  assert.deepEqual(normalizeSeat(` ${'x'.repeat(20)} `), { seat: 'x'.repeat(20) });
  // Counted like PostgreSQL counts them.
  assert.deepEqual(normalizeSeat('🪑'.repeat(20)), { seat: '🪑'.repeat(20) });
  assert.equal(normalizeSeat('x'.repeat(21)), null);
  assert.equal(normalizeSeat('B\n12'), null);
  assert.equal(normalizeSeat('B\u000012'), null);
  assert.equal(normalizeSeat(null), null);
  assert.equal(normalizeSeat(12), null);
});

test('Den eigenen Platz ändert jeder, fremde nur ein Admin.', () => {
  const participant = { id: '2', groups: [{ isAdminGroup: false, grantedActions: [] }] };
  const admin = { id: '1', groups: [{ isAdminGroup: true, grantedActions: [] }] };
  assert.equal(canChangeSeat(participant, '2'), true);
  assert.equal(canChangeSeat(participant, '3'), false);
  assert.equal(canChangeSeat(admin, '3'), true);
});

test('Doppelt ist ein Platz, den mehrere aktive Konten nennen, ohne Rücksicht auf Groß- und Kleinschreibung.', () => {
  const account = (id: string, seat: string | null, status: 'active' | 'disabled' = 'active') => ({ id, seat, status });
  assert.deepEqual([...accountsWithSharedSeat([
    account('1', 'B12'), account('2', 'b12'), account('3', 'B13'),
    account('4', null), account('5', null),
    account('6', 'C1'), account('7', 'C1', 'disabled'),
  ])].sort(), ['1', '2']);
});
