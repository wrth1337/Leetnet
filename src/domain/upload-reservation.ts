// Whether an account may open one more upload. An open upload reserves what it has not received yet.

// The largest file, in decimal megabytes; 0 sets no limit of its own. The same range as the database constraint.
export const uploadMaxFileMbRange = { min: 0, max: 10_000_000 } as const;

// null: missing, not a whole number or outside the range.
export function parseUploadMaxFileMb(input: unknown): number | null {
  const text = typeof input === 'string' ? input.trim() : '';
  const value = Number(text);
  return /^\d+$/.test(text) && value <= uploadMaxFileMbRange.max ? value : null;
}

export type UploadReservation = {
  size: number;
  // The largest file admins allow; 0: no limit.
  maxFileBytes: number;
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
  | { allowed: false; reason: 'file-too-large'; maxBytes: number }
  | { allowed: false; reason: 'too-many-uploads'; maxOpen: number }
  | { allowed: false; reason: 'storage-full'; neededBytes: number; availableBytes: number }
  | { allowed: false; reason: 'upload-share'; pendingBytes: number; limitBytes: number };

export function decideUploadReservation(request: UploadReservation): ReservationDecision {
  const { size, maxFileBytes, freeBytes, keepFreeBytes, ownOpen, ownPending, othersPending, maxOpen, sharePercent } = request;
  // First: no amount of free space or finished uploads makes this file acceptable.
  if (maxFileBytes > 0 && size > maxFileBytes) return { allowed: false, reason: 'file-too-large', maxBytes: maxFileBytes };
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
