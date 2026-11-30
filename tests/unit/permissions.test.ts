import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminDashboardAction, canPerformGlobalAction } from '../../src/domain/permissions';

const editors = { grantedActions: ['posts.publish'] };
const kitchen = { grantedActions: ['announcements.publish'] };

test('A global action requires a matching grant from a group', () => {
  assert.equal(canPerformGlobalAction(null, 'posts.publish'), false);
  assert.equal(canPerformGlobalAction({ isAdmin: false, groups: [kitchen] }, 'posts.publish'), false);
  assert.equal(canPerformGlobalAction({ isAdmin: true, groups: [] }, 'posts.publish'), false);
});

test('Global grants from two different groups add up', () => {
  const account = { isAdmin: false, groups: [editors, kitchen] };
  assert.equal(canPerformGlobalAction(account, 'posts.publish'), true);
  assert.equal(canPerformGlobalAction(account, 'announcements.publish'), true);
  assert.equal(canPerformGlobalAction(account, 'posts.delete'), false);
});

test('Revoking one grant keeps access until the last matching grant disappears', () => {
  const secondEditorialGroup = { grantedActions: ['posts.publish'] };
  const account = { isAdmin: false, groups: [editors, secondEditorialGroup] };
  assert.equal(canPerformGlobalAction(account, 'posts.publish'), true);

  secondEditorialGroup.grantedActions = [];
  assert.equal(canPerformGlobalAction(account, 'posts.publish'), true);

  account.groups = [secondEditorialGroup];
  assert.equal(canPerformGlobalAction(account, 'posts.publish'), false);
});

test('Dashboard access requires the admin flag', () => {
  assert.equal(canPerformGlobalAction({ isAdmin: true, groups: [] }, adminDashboardAction), true);
  assert.equal(canPerformGlobalAction({
    isAdmin: false,
    groups: [{ grantedActions: [adminDashboardAction] }],
  }, adminDashboardAction), false);
});
