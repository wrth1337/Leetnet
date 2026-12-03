import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialsOf } from '../../src/domain/initials';

test('Initials come from first and last name in capitals.', () => {
  assert.equal(initialsOf('benjamin', 'Wirth', 'BWirth'), 'BW');
  assert.equal(initialsOf('Özlem', 'Äbel', 'OÄ'), 'ÖÄ');
});

test('A missing name falls back to the nickname, and an empty one to a placeholder.', () => {
  assert.equal(initialsOf('', '  ', 'admin'), 'A');
  assert.equal(initialsOf('Zora', '', 'Zweiter'), 'Z');
  assert.equal(initialsOf('', '', ''), '?');
});
