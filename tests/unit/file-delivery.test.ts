import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attachmentDisposition } from '../../src/domain/content-disposition';
import { isFileName, normalizeMimeType } from '../../src/domain/file-names';
import { formatFileSize } from '../../src/domain/file-size';

test('Der Dateiname im Download behält Umlaute und bricht den Header nicht auf.', () => {
  assert.equal(attachmentDisposition('Karte.zip'), `attachment; filename="Karte.zip"; filename*=UTF-8''Karte.zip`);
  assert.equal(attachmentDisposition('Grüße "neu" (1)*.txt'),
    `attachment; filename="Gr__e _neu_ (1)*.txt"; filename*=UTF-8''Gr%C3%BC%C3%9Fe%20%22neu%22%20%281%29%2A.txt`);
  assert.equal(attachmentDisposition('🎮.exe'), `attachment; filename="_.exe"; filename*=UTF-8''%F0%9F%8E%AE.exe`);
});

test('Dateinamen ohne Pfad- und Steuerzeichen, höchstens 255 Zeichen.', () => {
  for (const name of ['a', '..', 'Mod (final).zip', '🎮'.repeat(255)]) assert.ok(isFileName(name), name);
  for (const name of ['', '   ', 'a/b', 'a\\b', 'a\nb', 'a\u0000', 'x'.repeat(256), '\ud800', 7]) {
    assert.ok(!isFileName(name), JSON.stringify(name));
  }
});

test('Der MIME-Typ wird ohne Parameter in Kleinbuchstaben gespeichert.', () => {
  assert.equal(normalizeMimeType('Text/Plain; charset=utf-8'), 'text/plain');
  assert.equal(normalizeMimeType('application/vnd.ms-excel'), 'application/vnd.ms-excel');
  for (const value of ['', 'text', 'text/pl ain', undefined]) {
    assert.equal(normalizeMimeType(value), 'application/octet-stream');
  }
});

test('Größen stehen dezimal mit Komma und einer Nachkommastelle unter 100.', () => {
  const cases = [[0, '0 B'], [999, '999 B'], [1200, '1,2 KB'], [19_812_345_678, '19,8 GB'], [512_000_000, '512 MB'],
    [99_940_000, '99,9 MB'], [99_960_000, '100 MB'], [999_960_000, '1,0 GB']] as const;
  for (const [bytes, text] of cases) assert.equal(formatFileSize('de', bytes), text);
});
