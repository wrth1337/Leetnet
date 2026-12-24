import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectImage } from '../../src/domain/image-file';
import { gif, solidPng, webp } from '../fixtures/images';

const inspected = (bytes: Buffer) => {
  const image = inspectImage(bytes);
  return image && `${image.type} ${image.width}x${image.height}`;
};

test('Type and size come from the bytes of each format', () => {
  assert.equal(inspected(solidPng(1, 2, 3, 300, 7)), 'image/png 300x7');
  assert.equal(inspected(gif(640, 480)), 'image/gif 640x480');
  assert.equal(inspected(webp('VP8 ', 320, 200)), 'image/webp 320x200');
  assert.equal(inspected(webp('VP8L', 16383, 2)), 'image/webp 16383x2');
  assert.equal(inspected(webp('VP8X', 100000, 3)), 'image/webp 100000x3');
});

test('Other content, broken headers and empty sizes are no image', () => {
  assert.equal(inspected(Buffer.from('<!doctype html><script>alert(1)</script>')), null);
  assert.equal(inspected(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.equal(inspected(solidPng(1, 2, 3).subarray(0, 20)), null);
  assert.equal(inspected(gif(0, 10)), null);
  assert.equal(inspected(webp('VP8 ', 320, 200).subarray(0, 25)), null);
  assert.equal(inspected(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt '), Buffer.alloc(20)])), null);
  assert.equal(inspected(Buffer.alloc(0)), null);
});
