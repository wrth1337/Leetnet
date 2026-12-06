import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideUploadReservation, type UploadReservation } from '../../src/domain/upload-reservation';

// 1100 free, 100 reserved: 1000 for uploads; a quarter of it is 250.
const request = (changes: Partial<UploadReservation> = {}): UploadReservation => ({
  size: 100, freeBytes: 1100, keepFreeBytes: 100, ownOpen: 0, ownPending: 0, othersPending: 0, maxOpen: 3, sharePercent: 25,
  ...changes,
});

test('Der erste Upload eines Kontos darf den ganzen verfügbaren Speicher beanspruchen.', () => {
  assert.deepEqual(decideUploadReservation(request({ size: 1000 })), { allowed: true });
  assert.deepEqual(decideUploadReservation(request({ size: 1001 })),
    { allowed: false, reason: 'storage-full', neededBytes: 1001, availableBytes: 1000 });
});

test('Weitere Uploads bleiben zusammen innerhalb des Anteils.', () => {
  const second = { ownOpen: 1, ownPending: 150 };
  assert.deepEqual(decideUploadReservation(request({ ...second, size: 100 })), { allowed: true });
  assert.deepEqual(decideUploadReservation(request({ ...second, size: 101 })),
    { allowed: false, reason: 'upload-share', pendingBytes: 150, limitBytes: 250 });
});

test('Reservierungen anderer Konten verkleinern den Anteil, eigene nicht.', () => {
  const decision = decideUploadReservation(request({ ownOpen: 1, ownPending: 100, othersPending: 600, size: 1 }));
  assert.deepEqual(decision, { allowed: false, reason: 'upload-share', pendingBytes: 100, limitBytes: 100 });
});

test('Nach der höchsten Anzahl offener Uploads kommt keiner dazu, auch kein leerer.', () => {
  assert.deepEqual(decideUploadReservation(request({ ownOpen: 2, size: 0 })), { allowed: true });
  assert.deepEqual(decideUploadReservation(request({ ownOpen: 3, size: 0 })),
    { allowed: false, reason: 'too-many-uploads', maxOpen: 3 });
});
