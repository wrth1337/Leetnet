import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoryGrantChanges } from '../../src/domain/category-grants';
import {
  containsPattern, defaultFileSort, filesPerView, hasPreview, maxFilesPerRequest, parseFileListQuery, toggledFileSort,
} from '../../src/domain/file-catalog';
import { canMoveFile } from '../../src/domain/file-permissions';

const params = (query: string) => new URLSearchParams(query);

test('The request to the file list has defaults and rejects unknown values.', () => {
  assert.deepEqual(parseFileListQuery(params('category=7')), {
    categoryId: '7', search: '', sort: defaultFileSort, limit: filesPerView, after: null,
  });
  assert.deepEqual(parseFileListQuery(params('q=%20patch%20&sort=size&dir=asc&limit=500&after=abc')), {
    categoryId: null, search: 'patch', sort: { key: 'size', direction: 'asc' }, limit: 500, after: 'abc',
  });
  // Neither a category nor a search, a foreign id, an unknown sort, a limit out of range.
  for (const query of ['', 'q=%20', 'category=0', 'category=a', 'category=1&sort=path', 'category=1&dir=up', 'category=1&limit=0',
    `category=1&limit=${maxFilesPerRequest + 1}`, 'category=1&limit=1.5', `q=${'x'.repeat(201)}`]) {
    assert.equal(parseFileListQuery(params(query)), null, query);
  }
});

test('The search treats wildcards and escaping as ordinary characters.', () => {
  assert.equal(containsPattern('patch'), '%patch%');
  assert.equal(containsPattern('100%_fertig\\'), '%100\\%\\_fertig\\\\%');
});

test('A second click on the sorted column reverses the direction.', () => {
  const byName = toggledFileSort(defaultFileSort, 'name');
  assert.deepEqual(byName, { key: 'name', direction: 'asc' });
  assert.deepEqual(toggledFileSort(byName, 'name'), { key: 'name', direction: 'desc' });
  assert.deepEqual(toggledFileSort(byName, 'uploadedAt'), defaultFileSort);
  assert.deepEqual(toggledFileSort(defaultFileSort, 'uploadedAt'), { key: 'uploadedAt', direction: 'asc' });
});

test('Only raster images up to the limit have a preview.', () => {
  assert.equal(hasPreview('image/png', 100, 100), true);
  assert.equal(hasPreview('image/webp', 1, 100), true);
  assert.equal(hasPreview('image/png', 101, 100), false);
  assert.equal(hasPreview('image/png', 0, 100), false);
  assert.equal(hasPreview('image/svg+xml', 10, 100), false);
  assert.equal(hasPreview('application/zip', 10, 100), false);
  assert.equal(hasPreview('image/png', 10, 0), false);
});

test('When moving, only groups with changed access are named.', () => {
  const groups = [
    { id: '1', name: 'Gäste', color: 'pink' }, { id: '2', name: 'Orga', color: 'green' }, { id: '3', name: 'Teilnehmer', color: 'neutral' },
  ] as const;
  const changes = categoryGrantChanges(groups,
    [{ groupId: '2', access: 'upload' }, { groupId: '3', access: 'download' }],
    [{ groupId: '2', access: 'upload' }, { groupId: '1', access: 'download' }]);
  assert.deepEqual(changes, [
    { groupId: '1', group: 'Gäste', color: 'pink', from: 'none', to: 'download' },
    { groupId: '3', group: 'Teilnehmer', color: 'neutral', from: 'download', to: 'none' },
  ]);
});

test('Only active admins may move.', () => {
  const admin = { id: '1', active: true, groups: [{ id: '1', isAdminGroup: true }] };
  assert.equal(canMoveFile(admin), true);
  assert.equal(canMoveFile({ ...admin, active: false }), false);
  assert.equal(canMoveFile({ ...admin, groups: [{ id: '2', isAdminGroup: false }] }), false);
  assert.equal(canMoveFile(null), false);
});
