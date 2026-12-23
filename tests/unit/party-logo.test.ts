import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkLogo, maximumLogoBytes } from '../../src/domain/party-logo';
import { requestBodyLimit } from '../../src/domain/request-size';
import { solidPng } from '../fixtures/images';

test('A logo counts by its bytes, not by what the upload claims', () => {
  assert.deepEqual(checkLogo(solidPng(1, 2, 3)), { type: 'image/png' });
  assert.deepEqual(checkLogo(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])), { type: 'image/jpeg' });
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
  assert.deepEqual(checkLogo(webp), { type: 'image/webp' });
  // RIFF without WEBP is another container (WAV).
  assert.deepEqual(checkLogo(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt ')])), { error: 'unsupported' });
  assert.deepEqual(checkLogo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), { error: 'unsupported' });
  assert.deepEqual(checkLogo(new Uint8Array()), { error: 'empty' });
});

test('The size limit is 1 MiB exactly', () => {
  const png = Buffer.concat([solidPng(0, 0, 0), Buffer.alloc(maximumLogoBytes)]);
  assert.deepEqual(checkLogo(png), { error: 'too-large' });
  assert.deepEqual(checkLogo(png.subarray(0, maximumLogoBytes)), { type: 'image/png' });
});

test('Only the logo form may carry more than 1 MiB', () => {
  assert.ok(requestBodyLimit({ method: 'POST', url: '/admin/api/party-logo' }, 1) > maximumLogoBytes);
  assert.ok(requestBodyLimit({ method: 'POST', url: '/admin/api/party-name' }, 1) <= maximumLogoBytes);
});
