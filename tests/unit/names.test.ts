import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nameSkeleton, nicknameConflict, normalizeNameText } from '../../src/domain/names';

test('Names with invisible or reordering characters are refused.', () => {
  // RIGHT-TO-LEFT OVERRIDE, ZERO WIDTH JOINER, RIGHT-TO-LEFT MARK, soft hyphen, Hangul filler, line separator.
  for (const name of ['‮nimdA', 'Ad‍min', 'Admin‏', 'Ad­min', 'Adminㅤ', 'Ad min']) {
    assert.equal(normalizeNameText(name), null, JSON.stringify(name));
  }
});

test('Names that mix alphabets with lookalike letters are refused.', () => {
  // Cyrillic А, Greek ο and Cherokee Ꭺ among Latin letters.
  for (const name of ['Аdmin', 'Bοb', 'Ꭺdmin']) assert.equal(normalizeNameText(name), null, name);
});

test('Names in one alphabet are stored in their NFKC form.', () => {
  assert.equal(normalizeNameText('  Jürgen '), 'Jürgen');
  assert.equal(normalizeNameText('Ｊürgen'), 'Jürgen');
  for (const name of ['Иван', 'Ελένη', '山田', 'Lin 山田', 'שלום', 'Ana-María O’Neil', 'Ich ❤️ LAN']) {
    assert.equal(normalizeNameText(name), name);
  }
});

test('The skeleton ignores case and lookalike letters but not diacritics.', () => {
  assert.equal(nameSkeleton('Соса'), nameSkeleton('Coca'));
  assert.equal(nameSkeleton('Іvan'), nameSkeleton('lvan'));
  assert.notEqual(nameSkeleton('Müller'), nameSkeleton('Muller'));
});

test('A nickname conflicts with equal, lookalike and protected names.', () => {
  assert.equal(nicknameConflict('coca', ['Coca']), 'taken');
  assert.equal(nicknameConflict('Соса', ['Coca']), 'confusable');
  assert.equal(nicknameConflict('B0b', ['Bob']), 'confusable');
  for (const name of ['Adm1n', 'AdmIn', 'ADMINISTRATOR', 'Sуstem']) assert.equal(nicknameConflict(name, []), 'confusable', name);
  assert.equal(nicknameConflict('Admin2', ['Admin']), null);
  assert.equal(nicknameConflict('Muller', ['Müller']), null);
});
