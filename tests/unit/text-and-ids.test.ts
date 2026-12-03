import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeContentInput } from '../../src/domain/content-input';
import { compareEntityIds, isEntityId } from '../../src/domain/entity-id';
import { normalizePartyName } from '../../src/domain/party-name';
import { characterCount, cleanText } from '../../src/domain/text';

test('Ein Emoji zählt als ein Zeichen und ein Zeilenumbruch als eines.', () => {
  assert.equal(characterCount('a🍕ü'), 3);
  assert.equal(characterCount(cleanText('  eins\r\nzwei\rdrei \r\n')), 14);
});

test('Namen und Inhalte zählen wie Chat und Kommentare nach Zeichen, nicht nach UTF-16-Einheiten.', () => {
  assert.equal(normalizePartyName('🍕'.repeat(120)), '🍕'.repeat(120));
  assert.equal(normalizePartyName('🍕'.repeat(121)), null);
  assert.ok(normalizeContentInput('🍕'.repeat(120), '🍕'.repeat(20_000)));
  assert.equal(normalizeContentInput('🍕'.repeat(121), 'Text'), null);
  assert.equal(normalizeContentInput('Titel', '🍕'.repeat(20_001)), null);
});

test('Gültig sind nur positive Dezimalzahlen ohne führende Null mit höchstens 18 Stellen.', () => {
  for (const id of ['1', '42', '9'.repeat(18)]) assert.equal(isEntityId(id), true, id);
  for (const id of ['', '0', '007', '-1', '1.5', '1e3', ' 1', '1\n', '9'.repeat(19), 1, null, undefined]) {
    assert.equal(isEntityId(id), false, String(id));
  }
});

test('IDs werden als Zahlen verglichen, auch jenseits der Number-Genauigkeit.', () => {
  assert.deepEqual(['10', '9', '100000000000000001', '100000000000000000'].sort(compareEntityIds),
    ['9', '10', '100000000000000000', '100000000000000001']);
  assert.equal(compareEntityIds('7', '7'), 0);
});
