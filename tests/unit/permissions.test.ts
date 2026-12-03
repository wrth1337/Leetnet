import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminDashboardAction, canPerformGlobalAction, isAdmin } from '../../src/domain/permissions';

const editors = { isAdminGroup: false, grantedActions: ['pages.publish'] };
const kitchen = { isAdminGroup: false, grantedActions: ['announcements.publish'] };
const admins = { isAdminGroup: true, grantedActions: [] };

test('A global action requires a matching grant from a group', () => {
  assert.equal(canPerformGlobalAction(null, 'pages.publish'), false);
  assert.equal(canPerformGlobalAction({ groups: [kitchen] }, 'pages.publish'), false);
  assert.equal(canPerformGlobalAction({ groups: [] }, 'pages.publish'), false);
});

test('Global grants from two different groups add up', () => {
  const account = { groups: [editors, kitchen] };
  assert.equal(canPerformGlobalAction(account, 'pages.publish'), true);
  assert.equal(canPerformGlobalAction(account, 'announcements.publish'), true);
  assert.equal(canPerformGlobalAction(account, 'pages.delete'), false);
});

test('Revoking one grant keeps access until the last matching grant disappears', () => {
  const secondEditorialGroup = { isAdminGroup: false, grantedActions: ['pages.publish'] };
  const account = { groups: [editors, secondEditorialGroup] };
  assert.equal(canPerformGlobalAction(account, 'pages.publish'), true);

  secondEditorialGroup.grantedActions = [];
  assert.equal(canPerformGlobalAction(account, 'pages.publish'), true);

  account.groups = [secondEditorialGroup];
  assert.equal(canPerformGlobalAction(account, 'pages.publish'), false);
});

test('Membership in the admin group grants every action, even one no group was ever granted', () => {
  const account = { groups: [kitchen, admins] };
  assert.equal(isAdmin(account), true);
  assert.equal(canPerformGlobalAction(account, adminDashboardAction), true);
  assert.equal(canPerformGlobalAction(account, 'pages.publish'), true);
  assert.equal(canPerformGlobalAction(account, 'chat.rooms.write'), true);
});

test('Losing the admin membership leaves only the grants of the remaining groups', () => {
  const account = { groups: [kitchen, admins] };
  account.groups = [kitchen];
  assert.equal(isAdmin(account), false);
  assert.equal(canPerformGlobalAction(account, adminDashboardAction), false);
  assert.equal(canPerformGlobalAction(account, 'chat.rooms.write'), false);
  assert.equal(canPerformGlobalAction(account, 'announcements.publish'), true);
});

test('Dashboard access cannot be granted to a group as a single action', () => {
  assert.equal(canPerformGlobalAction({ groups: [{ isAdminGroup: false, grantedActions: [adminDashboardAction] }] }, adminDashboardAction), false);
  assert.equal(canPerformGlobalAction({ groups: [{ isAdminGroup: false, grantedActions: [] }] }, adminDashboardAction), false);
});
