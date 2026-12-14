import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAcceptablePassword, maximumNicknameLength, normalizeNickname } from '../../src/domain/credentials';

test('Nicknames are trimmed and checked for length and characters.', () => {
  assert.equal(normalizeNickname('  BWirth  '), 'BWirth');
  assert.equal(normalizeNickname('   '), null);
  assert.equal(normalizeNickname('a\0b'), null);
  assert.equal(normalizeNickname('a\nb'), null);
  assert.equal(normalizeNickname('\u202enimdA'), null);
  assert.equal(normalizeNickname('Ｊürgen'), 'Jürgen');
  assert.equal(normalizeNickname(42), null);
  assert.equal(normalizeNickname('x'.repeat(maximumNicknameLength)), 'x'.repeat(maximumNicknameLength));
  assert.equal(normalizeNickname('x'.repeat(maximumNicknameLength + 1)), null);
});

test('Passwords need 8 to 128 characters without null characters.', () => {
  assert.equal(isAcceptablePassword('kurz'), false);
  assert.equal(isAcceptablePassword('12345678'), true);
  assert.equal(isAcceptablePassword('x'.repeat(129)), false);
  assert.equal(isAcceptablePassword('abcdefgh\0'), false);
  assert.equal(isAcceptablePassword(undefined), false);
});
