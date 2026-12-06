// The storage directory (LANTERN_FILES_DIR). Contents live under their random storage key only, partial
// uploads next to them on the same file system, so that finishing an upload is one atomic rename.
import 'server-only';
import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const megabyte = 1024 * 1024;

function filesDirectory() {
  const directory = process.env.LANTERN_FILES_DIR;
  if (!directory) throw new Error('LANTERN_FILES_DIR must be set.');
  return directory;
}

export const contentDirectory = () => join(filesDirectory(), 'content');
export const partialDirectory = () => join(filesDirectory(), 'partial');
export const contentPath = (storageKey: string) => join(contentDirectory(), storageKey);
export const partialPath = (storageKey: string) => join(partialDirectory(), storageKey);

function wholeNumber(name: string, fallback: number, minimum: number, maximum: number) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be a whole number from ${minimum} to ${maximum}: ${process.env[name]}`);
  }
  return value;
}

const megabytes = (...args: Parameters<typeof wholeNumber>) => wholeNumber(...args) * megabyte;

// Space that uploads must leave free.
export const reservedBytes = () => megabytes('LANTERN_FILES_RESERVE_MB', 1024, 0, 1024 * 1024 * 1024);
// The largest part of a file one upload request may carry.
export const uploadChunkBytes = () => megabytes('LANTERN_UPLOAD_CHUNK_MB', 16, 1, 256);

// Images up to this size are shown as a preview in the catalog; 0 shows none.
export const previewMaxBytes = () => megabytes('LANTERN_PREVIEW_MAX_MB', 10, 0, 1024);

// An upload without any chunk for this long is given up and its partial content freed.
export const uploadExpiryHours = () => wholeNumber('LANTERN_UPLOAD_EXPIRY_HOURS', 24, 1, 24 * 365);
// The same for an upload that never received a chunk, which only reserves space.
export const uploadUnstartedMinutes = () => wholeNumber('LANTERN_UPLOAD_UNSTARTED_MINUTES', 30, 1, 60 * 24 * 365);
// How many uploads one account may have open, and which share of the free space more than one may reserve.
export const uploadMaxOpen = () => wholeNumber('LANTERN_UPLOAD_MAX_OPEN', 3, 1, 100);
export const uploadAccountSharePercent = () => wholeNumber('LANTERN_UPLOAD_ACCOUNT_SHARE_PERCENT', 25, 1, 100);

// A large download that moves no byte for this long is ended and gives its place up.
export const downloadStallSeconds = () => wholeNumber('LANTERN_DOWNLOAD_STALL_SECONDS', 60, 1, 3600);

export async function freeBytes() {
  const { bavail, bsize } = await statfs(filesDirectory());
  return bavail * bsize;
}

// Run once at startup: a server that cannot store files must not start. The directory itself is not created,
// so that a missing mount does not silently fill the disk below it.
export async function prepareFileStorage() {
  reservedBytes();
  uploadChunkBytes();
  uploadExpiryHours();
  uploadUnstartedMinutes();
  uploadMaxOpen();
  uploadAccountSharePercent();
  previewMaxBytes();
  downloadStallSeconds();
  const directory = filesDirectory();
  if (!(await stat(directory)).isDirectory()) throw new Error(`${directory} is not a directory.`);
  const probe = `.probe-${randomUUID()}`;
  await mkdir(contentDirectory(), { recursive: true });
  await mkdir(partialDirectory(), { recursive: true });
  try {
    await writeFile(partialPath(probe), 'probe', { flag: 'wx' });
    await rename(partialPath(probe), contentPath(probe));
  } finally {
    await rm(partialPath(probe), { force: true });
    await rm(contentPath(probe), { force: true });
  }
}
