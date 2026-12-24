import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inlineDisposition } from '../../src/domain/content-disposition';
import { imageReference, maximumPageImageBytes, referencedImageIds } from '../../src/domain/page-images';
import { requestBodyLimit } from '../../src/domain/request-size';

test('A text names the images of its image references, each once', () => {
  const body = '![Halle](image:42 "Von oben"){medium}\n![](image:7) ![x](image:42){small}';
  assert.deepEqual(referencedImageIds(body), ['42', '7']);
  // Links, foreign addresses and unfinished or invalid references name nothing.
  assert.deepEqual(referencedImageIds('[Halle](image:1) ![a](https://example.test/image:2) ![a](image:03) ![a](image:4'), []);
  assert.deepEqual(referencedImageIds('!['.repeat(10_000)), []);
});

test('Only the image upload may carry 10 MiB', () => {
  assert.ok(requestBodyLimit({ method: 'POST', url: '/pages/images?page=1' }, 1) > maximumPageImageBytes);
  assert.ok(requestBodyLimit({ method: 'POST', url: '/pages' }, 1) < maximumPageImageBytes);
  assert.ok(requestBodyLimit({ method: 'PATCH', url: '/pages/images' }, 1) < maximumPageImageBytes);
});

test('An image is shown under its name', () => {
  assert.equal(inlineDisposition('Halle.png'), `inline; filename="Halle.png"; filename*=UTF-8''Halle.png`);
});

test('A written image reference is found again, whatever the alternative text holds', () => {
  assert.equal(imageReference('42', 'Hallenplan', 'full'), '![Hallenplan](image:42)');
  assert.equal(imageReference('7', ' Plan [Halle 2]\nvon oben \\', 'small'), '![Plan (Halle 2) von oben](image:7){small}');
  assert.deepEqual(referencedImageIds(imageReference('7', 'a](image:9) \\', 'medium')), ['7']);
});
