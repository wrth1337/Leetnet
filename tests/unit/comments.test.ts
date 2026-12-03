import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptsComments, canDeleteComment, normalizeComment } from '../../src/domain/comments';

test('A comment has 1 to 1000 characters after trimming.', () => {
  assert.equal(normalizeComment('  Bin dabei \r\n zweite Zeile \n'), 'Bin dabei \n zweite Zeile');
  assert.equal(normalizeComment('a'.repeat(1000)), 'a'.repeat(1000));
  assert.equal(normalizeComment(` ${'🍕'.repeat(1000)} `), '🍕'.repeat(1000));
  for (const rejected of ['', ' \n\t ', 'a'.repeat(1001), 'a\0b', undefined, 7]) assert.equal(normalizeComment(rejected), null);
});

test('Only active announcements accept comments.', () => {
  assert.equal(acceptsComments({ withdrawn: false }), true);
  assert.equal(acceptsComments({ withdrawn: true }), false);
});

test('Own comments can be deleted; foreign ones only by admins and holders of the announcement right.', () => {
  const account = (grantedActions: string[], isAdminGroup = false) => ({ id: 1, groups: [{ isAdminGroup, grantedActions }] });
  const own = { authorId: '1' };
  const foreign = { authorId: '2' };
  assert.equal(canDeleteComment(account([]), own), true);
  assert.equal(canDeleteComment(account([]), foreign), false);
  assert.equal(canDeleteComment(account(['pages.publish']), foreign), false);
  assert.equal(canDeleteComment(account(['announcements.publish']), foreign), true);
  assert.equal(canDeleteComment(account([], true), foreign), true);
  assert.equal(canDeleteComment(null, own), false);
});
