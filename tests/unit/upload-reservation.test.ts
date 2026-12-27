import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideUploadReservation, parseUploadMaxFileMb, type UploadReservation } from '../../src/domain/upload-reservation';

// 1100 free, 100 reserved: 1000 for uploads; a quarter of it is 250.
const request = (changes: Partial<UploadReservation> = {}): UploadReservation => ({
  size: 100, maxFileBytes: 0, freeBytes: 1100, keepFreeBytes: 100, ownOpen: 0, ownPending: 0, othersPending: 0, maxOpen: 3, sharePercent: 25,
  ...changes,
});

test('The first upload of an account may claim all the available storage.', () => {
  assert.deepEqual(decideUploadReservation(request({ size: 1000 })), { allowed: true });
  assert.deepEqual(decideUploadReservation(request({ size: 1001 })),
    { allowed: false, reason: 'storage-full', neededBytes: 1001, availableBytes: 1000 });
});

test('Further uploads stay together within the share.', () => {
  const second = { ownOpen: 1, ownPending: 150 };
  assert.deepEqual(decideUploadReservation(request({ ...second, size: 100 })), { allowed: true });
  assert.deepEqual(decideUploadReservation(request({ ...second, size: 101 })),
    { allowed: false, reason: 'upload-share', pendingBytes: 150, limitBytes: 250 });
});

test("Other accounts' reservations shrink the share, one's own do not.", () => {
  const decision = decideUploadReservation(request({ ownOpen: 1, ownPending: 100, othersPending: 600, size: 1 }));
  assert.deepEqual(decision, { allowed: false, reason: 'upload-share', pendingBytes: 100, limitBytes: 100 });
});

test('After the highest number of open uploads none is added, not even an empty one.', () => {
  assert.deepEqual(decideUploadReservation(request({ ownOpen: 2, size: 0 })), { allowed: true });
  assert.deepEqual(decideUploadReservation(request({ ownOpen: 3, size: 0 })),
    { allowed: false, reason: 'too-many-uploads', maxOpen: 3 });
});

test('A file above the limit of the admins is refused, whatever the free space and open uploads.', () => {
  assert.deepEqual(decideUploadReservation(request({ size: 101, maxFileBytes: 100, ownOpen: 3 })),
    { allowed: false, reason: 'file-too-large', maxBytes: 100 });
  assert.deepEqual(decideUploadReservation(request({ size: 100, maxFileBytes: 100 })), { allowed: true });
  assert.equal(parseUploadMaxFileMb(' 20000 '), 20000);
  for (const input of ['', '-1', '1.5', '10000001', null]) assert.equal(parseUploadMaxFileMb(input), null);
});
