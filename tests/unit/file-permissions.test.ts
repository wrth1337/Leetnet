import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canAccessCategory, canChangeFile, categoryAccess, type CategoryAccess } from '../../src/domain/file-permissions';

type Actor = NonNullable<Parameters<typeof categoryAccess>[0]>;
type Grants = Parameters<typeof categoryAccess>[1];

const adminGroup = { id: '1', isAdminGroup: true };
const orga = { id: '2', isAdminGroup: false };
const crew = { id: '3', isAdminGroup: false };
const kitchen = { id: '4', isAdminGroup: false };

const account = (id: string, groups: (typeof orga)[] = [], active = true): Actor => ({ id, active, groups });

// "Patches": Crew downloads, Orga uploads.
const patches: Grants = [{ groupId: '3', access: 'download' }, { groupId: '2', access: 'upload' }];

const cases: { name: string; actor: Actor | null; grants?: Grants; expected: CategoryAccess; own: boolean; foreign: boolean }[] = [
  { name: 'download only', actor: account('10', [crew]), expected: 'download', own: true, foreign: false },
  { name: 'upload includes download', actor: account('10', [orga]), expected: 'upload', own: true, foreign: false },
  { name: 'group without a grant', actor: account('10', [kitchen]), expected: 'none', own: false, foreign: false },
  { name: 'account without groups', actor: account('10'), expected: 'none', own: false, foreign: false },
  { name: 'category without any grant', actor: account('10', [orga]), grants: [], expected: 'none', own: false, foreign: false },
  { name: 'several groups add up to the higher level', actor: account('10', [crew, orga]), expected: 'upload', own: true, foreign: false },
  { name: 'an ungranted group does not lower a granted one', actor: account('10', [kitchen, crew]), expected: 'download', own: true, foreign: false },
  { name: 'admin without a grant', actor: account('10', [adminGroup]), grants: [], expected: 'upload', own: true, foreign: true },
  { name: 'uploader after losing the upload group', actor: account('10', [crew]), expected: 'download', own: true, foreign: false },
  { name: 'uploader after losing every grant', actor: account('10', [orga]), grants: [], expected: 'none', own: false, foreign: false },
  { name: 'deactivated uploader', actor: account('10', [orga], false), expected: 'none', own: false, foreign: false },
  { name: 'deactivated admin', actor: account('10', [adminGroup], false), expected: 'none', own: false, foreign: false },
  { name: 'missing account', actor: null, expected: 'none', own: false, foreign: false },
];

const actionsAllowedBy: Record<CategoryAccess, { view: boolean; download: boolean; upload: boolean }> = {
  none: { view: false, download: false, upload: false },
  download: { view: true, download: true, upload: false },
  upload: { view: true, download: true, upload: true },
};

for (const { name, actor, grants = patches, expected, own, foreign } of cases) {
  test(`File access: ${name}`, () => {
    assert.equal(categoryAccess(actor, grants), expected);
    for (const action of ['view', 'download', 'upload'] as const) {
      assert.equal(canAccessCategory(actor, grants, action), actionsAllowedBy[expected][action], action);
    }
    // Rename and delete: of the account's own file and of somebody else's.
    assert.equal(canChangeFile(actor, { uploaderId: '10' }, grants), own, 'own file');
    assert.equal(canChangeFile(actor, { uploaderId: '11' }, grants), foreign, 'foreign file');
  });
}

test('File access: numeric and string ids name the same group and uploader', () => {
  const actor = { id: 10, active: true, groups: [{ id: 2, isAdminGroup: false }] };
  assert.equal(categoryAccess(actor, patches), 'upload');
  assert.equal(canChangeFile(actor, { uploaderId: '10' }, patches), true);
});
