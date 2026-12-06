import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSameUploadSource } from '../../src/domain/upload-source';

const upload = { name: 'Spiel.zip', size: 21_474_836_480, lastModified: 1_764_849_600_123 };

test('Nur dieselbe Datei setzt einen Upload fort.', () => {
  assert.equal(isSameUploadSource(upload, { ...upload }), true);
  for (const other of [
    { ...upload, name: 'spiel.zip' },
    { ...upload, size: upload.size - 1 },
    // Saved again a millisecond later: a different content is possible.
    { ...upload, lastModified: upload.lastModified + 1 },
  ]) assert.equal(isSameUploadSource(upload, other), false, JSON.stringify(other));
});
