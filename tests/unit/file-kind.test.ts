import assert from 'node:assert/strict';
import test from 'node:test';
import { fileKind } from '../../src/domain/file-kind';

const generic = 'application/octet-stream';

test('The extension decides the kind of a file, whatever its case.', () => {
  const names = ['maps.ZIP', 'readme.md', 'rules.pdf', 'final.mkv', 'seatplan.png', 'setup.exe'];
  assert.deepEqual(names.map((name) => fileKind(name, generic)), ['archive', 'text', 'pdf', 'video', 'image', 'program']);
  assert.equal(fileKind('backup.tar.gz', 'text/plain'), 'archive');
});

test('Without a known extension the type helps, and otherwise the file stays neutral.', () => {
  assert.equal(fileKind('screenshot', 'image/png'), 'image');
  assert.equal(fileKind('notes', 'text/plain'), 'text');
  assert.equal(fileKind('de_dust2.bsp', generic), 'other');
  assert.equal(fileKind('zip', generic), 'other');
});
