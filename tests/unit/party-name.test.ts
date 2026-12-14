import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizePartyName } from '../../src/domain/party-name';

test('LAN party names must not consist only of spaces.', () => {
  assert.equal(normalizePartyName(' \t\n\u00a0 '), null);
  assert.equal(normalizePartyName('  ColdOak LAN  '), 'ColdOak LAN');
  assert.equal(normalizePartyName('North\0con'), null);
  assert.equal(normalizePartyName('x'.repeat(121)), null);
  assert.equal(normalizePartyName(null), null);
});
