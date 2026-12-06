import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoryGrantChanges } from '../../src/domain/category-grants';
import {
  defaultFileSort, hasPreview, searchFiles, sortFiles, toggledFileSort, type CatalogFile,
} from '../../src/domain/file-catalog';
import { canMoveFile } from '../../src/domain/file-permissions';

const file = (name: string, sizeBytes: number, uploader: string, uploadedAt: string): CatalogFile => ({
  uploaderId: '1',
  id: name, categoryId: '1', name, sizeBytes, uploader, uploadedAt, uploadedAtExact: '', mayChange: false, preview: false,
});

const files = [
  file('patch 10.zip', 30, 'Olga', '2026-01-02T10:00:00.000Z'),
  file('Patch 2.zip', 10, 'berta', '2026-01-03T10:00:00.000Z'),
  file('Übersicht.png', 20, 'Anna', '2026-01-02T10:00:00.000Z'),
];
const names = (list: CatalogFile[]) => list.map(({ name }) => name);

test('Standard ist der Zeitpunkt absteigend; bei Gleichstand entscheidet der Name.', () => {
  assert.deepEqual(names(sortFiles(files, defaultFileSort)), ['Patch 2.zip', 'patch 10.zip', 'Übersicht.png']);
});

test('Sortiert nach Name, Größe und Uploader; ein zweiter Klick kehrt die Richtung um.', () => {
  const byName = toggledFileSort(defaultFileSort, 'name');
  assert.deepEqual(byName, { key: 'name', direction: 'asc' });
  assert.deepEqual(names(sortFiles(files, byName)), ['Patch 2.zip', 'patch 10.zip', 'Übersicht.png']);
  assert.deepEqual(names(sortFiles(files, toggledFileSort(byName, 'name'))), ['Übersicht.png', 'patch 10.zip', 'Patch 2.zip']);
  assert.deepEqual(names(sortFiles(files, { key: 'size', direction: 'asc' })), ['Patch 2.zip', 'Übersicht.png', 'patch 10.zip']);
  assert.deepEqual(names(sortFiles(files, { key: 'uploader', direction: 'asc' })), ['Übersicht.png', 'Patch 2.zip', 'patch 10.zip']);
  assert.deepEqual(toggledFileSort(byName, 'uploadedAt'), defaultFileSort);
});

test('Die Suche findet Teilstrings ohne Unterscheidung von Groß- und Kleinschreibung.', () => {
  assert.deepEqual(names(searchFiles(files, ' PATCH ')), ['patch 10.zip', 'Patch 2.zip']);
  assert.deepEqual(names(searchFiles(files, 'übers')), ['Übersicht.png']);
  assert.deepEqual(searchFiles(files, 'fehlt'), []);
});

test('Eine Vorschau haben nur Rasterbilder bis zur Grenze.', () => {
  assert.equal(hasPreview('image/png', 100, 100), true);
  assert.equal(hasPreview('image/webp', 1, 100), true);
  assert.equal(hasPreview('image/png', 101, 100), false);
  assert.equal(hasPreview('image/png', 0, 100), false);
  assert.equal(hasPreview('image/svg+xml', 10, 100), false);
  assert.equal(hasPreview('application/zip', 10, 100), false);
  assert.equal(hasPreview('image/png', 10, 0), false);
});

test('Beim Verschieben werden nur Gruppen mit geändertem Zugriff genannt.', () => {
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

test('Verschieben dürfen nur aktive Admins.', () => {
  const admin = { id: '1', active: true, groups: [{ id: '1', isAdminGroup: true }] };
  assert.equal(canMoveFile(admin), true);
  assert.equal(canMoveFile({ ...admin, active: false }), false);
  assert.equal(canMoveFile({ ...admin, groups: [{ id: '2', isAdminGroup: false }] }), false);
  assert.equal(canMoveFile(null), false);
});
