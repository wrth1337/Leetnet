import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanJpeg } from '../../src/domain/jpeg-metadata';
import { photoJpeg } from '../fixtures/images';

const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

test('Positions, comments and appended pictures go, image data and colour profile stay', () => {
  const source = photoJpeg({ width: 300, height: 200 });
  assert.match(text(source), /GPS-Ort/);
  const clean = cleanJpeg(source)!;
  const result = text(clean.bytes);
  assert.doesNotMatch(result, /Ort|Exif|Zweitbild|MPF/);
  assert.match(result, /JFIF/);
  assert.match(result, /ICC_PROFILE\0Farbprofil/);
  // The image data with its stuffed byte and restart marker, unchanged, and nothing after the end.
  assert.ok(Buffer.from(clean.bytes).includes(Buffer.from([0x11, 0xff, 0x00, 0x22, 0xff, 0xd0, 0x33, 0xff, 0xd9])));
  assert.equal(result.indexOf('\xff\xd9'), result.length - 2);
  assert.deepEqual([clean.width, clean.height], [300, 200]);
  // Cleaning again changes nothing.
  assert.deepEqual(cleanJpeg(clean.bytes)!.bytes, clean.bytes);
});

test('The orientation stays alone and turns the size', () => {
  const clean = cleanJpeg(photoJpeg({ width: 300, height: 200, orientation: 6 }))!;
  assert.match(text(clean.bytes), /Exif\0\0MM/);
  assert.doesNotMatch(text(clean.bytes), /GPS/);
  assert.deepEqual([clean.width, clean.height], [200, 300]);
  const again = cleanJpeg(clean.bytes)!;
  assert.deepEqual([again.width, again.height], [200, 300]);
});

test('All scans of a progressive picture stay', () => {
  const clean = cleanJpeg(photoJpeg({ progressive: true }))!;
  assert.equal(text(clean.bytes).split('\xff\xda').length, 3);
});

test('Without a frame or image data it is refused, a damaged EXIF block is only dropped', () => {
  assert.equal(cleanJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), null);
  assert.equal(cleanJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0])), null);
  assert.equal(cleanJpeg(Buffer.from('<html>')), null);
  const damaged = photoJpeg();
  // The directory offset of the first EXIF block points far outside.
  damaged.writeUInt32LE(0x7fffffff, damaged.indexOf('II*\0') + 4);
  assert.doesNotMatch(text(cleanJpeg(damaged)!.bytes), /GPS/);
});
