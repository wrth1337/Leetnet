import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canAddMember, canDeleteGroup, canLeaveGroup, canRemoveMember, canRenameGroup, hasSwitchableGrants } from '../../src/domain/group-protection';
import { grantableActions } from '../../src/domain/group-actions';
import { textsFor } from '../../src/domain/i18n/texts';

test('Only custom groups can be deleted; the admin group cannot be renamed or switched', () => {
  assert.equal(canDeleteGroup('custom'), true);
  assert.equal(canDeleteGroup('participants'), false);
  assert.equal(canDeleteGroup('admin'), false);

  assert.equal(canRenameGroup('custom'), true);
  assert.equal(canRenameGroup('participants'), true);
  assert.equal(canRenameGroup('admin'), false);

  assert.equal(hasSwitchableGrants('admin'), false);
  assert.equal(hasSwitchableGrants('participants'), true);
  assert.equal(hasSwitchableGrants('custom'), true);
});

test('Nobody leaves the default group "Teilnehmer"', () => {
  assert.equal(canLeaveGroup('participants'), false);
  assert.equal(canLeaveGroup('admin'), true);
  assert.equal(canLeaveGroup('custom'), true);
});

test('Every grantable action has a label and a short description in both languages', () => {
  for (const language of ['de', 'en'] as const) {
    for (const action of grantableActions) {
      const texts = textsFor(language).admin.permissions.actions[action.key];
      assert.ok(texts.label.length > 3, action.key);
      assert.ok(texts.description.length > 10, action.key);
    }
  }
});

test('Das eingebaute Admin-Konto bleibt in der Admin-Gruppe, in anderen Gruppen lässt es sich entfernen', () => {
  assert.equal(canRemoveMember('admin', { isBuiltInAdmin: true }), false);
  assert.equal(canRemoveMember('admin', { isBuiltInAdmin: false }), true);
  assert.equal(canRemoveMember('custom', { isBuiltInAdmin: true }), true);
  assert.equal(canRemoveMember('participants', { isBuiltInAdmin: false }), false);
});

test('Only active accounts can be added to a group', () => {
  assert.equal(canAddMember({ status: 'active' }), true);
  assert.equal(canAddMember({ status: 'disabled' }), false);
});
