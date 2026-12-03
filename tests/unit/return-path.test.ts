import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loginLocation, safeReturnPath } from '../../src/domain/return-path';

test('The login only leads back to a path within this app.', () => {
  assert.equal(safeReturnPath('/chat'), '/chat');
  assert.equal(safeReturnPath('/chat/rooms/7?x=1'), '/chat/rooms/7?x=1');
  assert.equal(safeReturnPath('/pages/3#top'), '/pages/3#top');
  for (const foreign of [
    '//evil', '/\\evil', '\\/evil', 'https://evil.example/', 'javascript:alert(1)', 'chat', '', ' /chat',
    '/\t/evil', '/\n/evil', '/chat\r\nSet-Cookie: a=b', '/.//evil', '/chat/..//evil', `/${'a'.repeat(2048)}`,
  ]) {
    assert.equal(safeReturnPath(foreign), null, JSON.stringify(foreign));
  }
  for (const value of [undefined, null, 7, ['/chat']]) assert.equal(safeReturnPath(value), null);
});

test('The login address carries an accepted return path and drops any other.', () => {
  assert.equal(loginLocation('required'), '/?login=required#login');
  assert.equal(loginLocation('required', '/chat?x=1'), '/?login=required&next=%2Fchat%3Fx%3D1#login');
  assert.equal(loginLocation('invalid-credentials', '//evil'), '/?login=invalid-credentials#login');
});
