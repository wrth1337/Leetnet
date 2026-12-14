import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeContentInput } from '../../src/domain/content-input';
import { compareEntityIds, isEntityId } from '../../src/domain/entity-id';
import { normalizePartyName } from '../../src/domain/party-name';
import { characterCount, cleanText } from '../../src/domain/text';

test('An emoji counts as one character and a line break as one.', () => {
  assert.equal(characterCount('a🍕ü'), 3);
  assert.equal(characterCount(cleanText('  eins\r\nzwei\rdrei \r\n')), 14);
});

test('Names and contents count like chat and comments by characters, not by UTF-16 units.', () => {
  assert.equal(normalizePartyName('🍕'.repeat(120)), '🍕'.repeat(120));
  assert.equal(normalizePartyName('🍕'.repeat(121)), null);
  assert.ok(normalizeContentInput('🍕'.repeat(120), '🍕'.repeat(20_000)));
  assert.equal(normalizeContentInput('🍕'.repeat(121), 'Text'), null);
  assert.equal(normalizeContentInput('Titel', '🍕'.repeat(20_001)), null);
});

test('Only positive decimal numbers without leading zero and at most 18 digits are valid.', () => {
  for (const id of ['1', '42', '9'.repeat(18)]) assert.equal(isEntityId(id), true, id);
  for (const id of ['', '0', '007', '-1', '1.5', '1e3', ' 1', '1\n', '9'.repeat(19), 1, null, undefined]) {
    assert.equal(isEntityId(id), false, String(id));
  }
});

test('IDs are compared as numbers, even beyond Number precision.', () => {
  assert.deepEqual(['10', '9', '100000000000000001', '100000000000000000'].sort(compareEntityIds),
    ['9', '10', '100000000000000000', '100000000000000001']);
  assert.equal(compareEntityIds('7', '7'), 0);
});
