import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateDefaultNickname } from '../../src/domain/default-nickname';

test('A free base nickname uses the first initial and last name.', () => {
  assert.equal(generateDefaultNickname('Jack', 'Spreckelsen', []), 'JSpreckelsen');
});

test('Several occupied variants advance to the next free number.', () => {
  assert.equal(
    generateDefaultNickname('Jack', 'Spreckelsen', ['JSpreckelsen', 'JSpreckelsen2', 'JSpreckelsen3']),
    'JSpreckelsen4',
  );
});

test('The first free number is used when there is a gap in the sequence.', () => {
  assert.equal(
    generateDefaultNickname('Jack', 'Spreckelsen', ['JSpreckelsen', 'JSpreckelsen2', 'JSpreckelsen4']),
    'JSpreckelsen3',
  );
});

test('Nickname availability follows the case-insensitive account collation.', () => {
  assert.equal(generateDefaultNickname('Jack', 'Spreckelsen', ['jspreckelsen']), 'JSpreckelsen2');
});

test('A nickname that looks like a protected or a taken one counts as occupied.', () => {
  assert.equal(generateDefaultNickname('A', 'dmin', []), 'Admin2');
  assert.equal(generateDefaultNickname('С', 'оса', ['Coca']), 'Соса2');
});

test('With a first and a last name in different alphabets the last name alone is the base.', () => {
  assert.equal(generateDefaultNickname('Иван', 'Schmidt', []), 'Schmidt');
});
