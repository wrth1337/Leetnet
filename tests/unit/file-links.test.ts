import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileLinkId, linkedFiles } from '../../src/domain/file-links';

const host = 'lantern.lan:3000';

test('Nur die dauerhafte Dateiadresse dieser App wird als Datei erkannt.', () => {
  assert.equal(fileLinkId('http://lantern.lan:3000/files/12', host), '12');
  assert.equal(fileLinkId('https://LANtern.lan:3000/files/12', host), '12');
  for (const address of [
    'http://other.example/files/12', 'http://lantern.lan/files/12', 'http://lantern.lan:3000/files',
    'http://lantern.lan:3000/files/categories/1', 'http://lantern.lan:3000/files/12/manage',
    'http://lantern.lan:3000/files/012', 'http://lantern.lan:3000/files/abc', '/files/12',
  ]) assert.equal(fileLinkId(address, host), null, address);
});

test('Verlinkte Dateien eines Textes zählen einmal; nur ein reiner Link wird durch seine Karte ersetzt.', () => {
  const link = 'http://lantern.lan:3000/files/3';
  assert.deepEqual(linkedFiles(`  ${link}\n`, host), { ids: ['3'], linkOnly: true });
  assert.deepEqual(linkedFiles(`${link} ${link}`, host), { ids: ['3'], linkOnly: true });
  assert.deepEqual(linkedFiles(`Hier: ${link}.`, host), { ids: ['3'], linkOnly: false });
  assert.deepEqual(linkedFiles(`${link} http://lantern.lan:3000/files/4`, host), { ids: ['3', '4'], linkOnly: false });
  assert.deepEqual(linkedFiles('http://other.example/files/3', host), { ids: [], linkOnly: false });
});
