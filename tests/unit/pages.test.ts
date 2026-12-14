import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canCreateAnnouncement, canDeleteAnnouncement, canEditAnnouncement } from '../../src/domain/announcements';
import { maximumTitleLength, normalizeContentInput } from '../../src/domain/content-input';
import { canCreatePage, canEditPage, canManageAllPages } from '../../src/domain/pages';

const editor = { id: 1, groups: [{ isAdminGroup: false, grantedActions: ['pages.publish'] }] };
const kitchen = { id: 2, groups: [{ isAdminGroup: false, grantedActions: ['announcements.publish'] }] };
const admin = { id: 4, groups: [{ isAdminGroup: true, grantedActions: [] }] };

test('The author with publishing permission may edit their own page.', () => {
  assert.equal(canCreatePage(editor), true);
  assert.equal(canEditPage(editor, { authorId: '1' }), true);
});

test("Another author's page is locked despite the permission.", () => {
  assert.equal(canEditPage({ ...editor, id: 3 }, { authorId: 1 }), false);
});

test('Without publishing permission an account can neither create nor edit, even as author.', () => {
  assert.equal(canCreatePage(kitchen), false);
  assert.equal(canEditPage(kitchen, { authorId: 2 }), false);
  assert.equal(canCreatePage(null), false);
});

test('The former key posts.publish grants no page permission any more.', () => {
  const legacy = { id: 5, groups: [{ isAdminGroup: false, grantedActions: ['posts.publish'] }] };
  assert.equal(canCreatePage(legacy), false);
  assert.equal(canEditPage(legacy, { authorId: 5 }), false);
});

test('Title and text are trimmed and limited.', () => {
  assert.deepEqual(normalizeContentInput(' Titel ', ' Text\n'), { title: 'Titel', body: 'Text' });
  assert.deepEqual(normalizeContentInput('Titel', 'a\r\nb'), { title: 'Titel', body: 'a\nb' });
  assert.equal(normalizeContentInput('  ', 'Text'), null);
  assert.equal(normalizeContentInput('Titel', ''), null);
  assert.equal(normalizeContentInput('x'.repeat(maximumTitleLength + 1), 'Text'), null);
  assert.equal(normalizeContentInput('a\0', 'Text'), null);
  assert.equal(normalizeContentInput(1, 'Text'), null);
});

test('Page permission and announcement permission do not replace each other.', () => {
  assert.equal(canCreateAnnouncement(kitchen), true);
  assert.equal(canCreateAnnouncement(editor), false);
  assert.equal(canCreatePage(kitchen), false);
});

test('Admins may create pages and announcements without their group having a grant.', () => {
  assert.equal(canCreatePage(admin), true);
  assert.equal(canCreateAnnouncement(admin), true);
});

test('Any account with announcement permission edits an announcement, an account with only page permission does not.', () => {
  assert.equal(canEditAnnouncement(kitchen), true);
  assert.equal(canEditAnnouncement(editor), false);
  assert.equal(canEditPage(kitchen, { authorId: 2 }), false);
});

test('Only admins delete announcements, not even the kitchen with announcement permission.', () => {
  assert.equal(canDeleteAnnouncement(admin), true);
  assert.equal(canDeleteAnnouncement(kitchen), false);
  assert.equal(canDeleteAnnouncement(null), false);
});

test("An admin edits and deletes others' pages without a group grant.", () => {
  assert.equal(canEditPage(admin, { authorId: 1 }), true);
  assert.equal(canManageAllPages(admin), true);
});

test("An editorial member does not edit others' pages and deletes not even their own.", () => {
  assert.equal(canEditPage(editor, { authorId: 9 }), false);
  assert.equal(canEditPage(editor, { authorId: 1 }), true);
  assert.equal(canManageAllPages(editor), false);
  assert.equal(canManageAllPages(kitchen), false);
  assert.equal(canManageAllPages(null), false);
});

test("A revoked admin membership takes back the rights to others' pages.", () => {
  const former = { id: 4, groups: [{ isAdminGroup: false, grantedActions: ['pages.publish'] }] };
  assert.equal(canEditPage(former, { authorId: 1 }), false);
  assert.equal(canManageAllPages(former), false);
});
