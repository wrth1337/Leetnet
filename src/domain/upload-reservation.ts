// Whether an account may open one more upload. An open upload reserves what it has not received yet.

export type UploadReservation = {
  size: number;
  // Free space of the file system, and how much of it uploads must leave free.
  freeBytes: number;
  keepFreeBytes: number;
  ownOpen: number;
  ownPending: number;
  othersPending: number;
  maxOpen: number;
  sharePercent: number;
};

export type ReservationDecision =
  | { allowed: true }
  | { allowed: false; reason: 'too-many-uploads'; maxOpen: number }
  | { allowed: false; reason: 'storage-full'; neededBytes: number; availableBytes: number }
  | { allowed: false; reason: 'upload-share'; pendingBytes: number; limitBytes: number };

export function decideUploadReservation(request: UploadReservation): ReservationDecision {
  const { size, freeBytes, keepFreeBytes, ownOpen, ownPending, othersPending, maxOpen, sharePercent } = request;
  if (ownOpen >= maxOpen) return { allowed: false, reason: 'too-many-uploads', maxOpen };
  const availableBytes = Math.max(freeBytes - keepFreeBytes - othersPending - ownPending, 0);
  if (size > availableBytes) return { allowed: false, reason: 'storage-full', neededBytes: size, availableBytes };
  // A single upload may be as large as the storage allows, for game archives; only more of them are held to the share.
  if (ownOpen === 0) return { allowed: true };
  // The share is of the space the account would find without its own reservations.
  const limitBytes = Math.floor(Math.max(freeBytes - keepFreeBytes - othersPending, 0) * sharePercent / 100);
  if (ownPending + size > limitBytes) return { allowed: false, reason: 'upload-share', pendingBytes: ownPending, limitBytes };
  return { allowed: true };
}
