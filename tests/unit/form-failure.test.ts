import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formFailureLocation, formFailureOf, parseFormFailure } from '../../src/domain/form-failure';

test('A failure status becomes one of the fixed codes', () => {
  assert.equal(formFailureOf(404), 'not-found');
  assert.equal(formFailureOf(400), 'invalid');
  assert.equal(formFailureOf(422), 'invalid');
  assert.equal(formFailureOf(500), 'failed');
  assert.equal(formFailureOf(418), 'failed');
});

test('Only a known code from the address is accepted', () => {
  assert.equal(parseFormFailure('conflict'), 'conflict');
  assert.equal(parseFormFailure('<b>Gehackt</b>'), undefined);
  assert.equal(parseFormFailure(['conflict']), undefined);
  assert.equal(parseFormFailure(undefined), undefined);
});

test('The code goes in front of the anchor and keeps an existing query', () => {
  assert.equal(formFailureLocation('/admin/pages#admin-pages', 404), '/admin/pages?error=not-found#admin-pages');
  assert.equal(formFailureLocation('/announcements/7', 403), '/announcements/7?error=forbidden');
  assert.equal(formFailureLocation('/list?view=all', 500), '/list?view=all&error=failed');
});
