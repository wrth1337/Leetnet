// The downloads currently being answered: who loads what, how fast and since when. It hands out the places of
// the large ones, shares the bandwidth between them and ends those that may no longer run.
// The state lives in memory only; a restart ends every download anyway.
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import {
  admitDownload, bytesPerMegabyte, shareBandwidth, stalledDownloads, type DownloadLimits,
} from '@/domain/download-control';
import { downloadStallSeconds } from './storage';

// How often bandwidth is handed out, and how much of it one download may hold unused.
const tickMilliseconds = 50;
const creditSeconds = 0.2;
// How often a request looks again because something changed while it was looking.
const lookUpAttempts = 3;

type Transfer = {
  accountId: string;
  nickname: string;
  fileName: string;
  // A large file: it occupies a place of the account and shares the bandwidth.
  counted: boolean;
  totalBytes: number;
  sentBytes: number;
  startedAt: number;
  lastProgressAt: number;
  sampledBytes: number;
  bytesPerSecond: number | null;
  // Bytes it may send before it has to wait again.
  credit: number;
  wake: (() => void) | null;
};

type Entry = {
  id: string;
  fileId: string;
  // Of the session it was requested with, to check the rights again.
  token: string;
  tokenHash: string;
  response: ServerResponse;
  // Counts what happened before the answer began; the request then looks everything up again.
  invalidations: number;
  ended: boolean;
  // null until the answer begins.
  transfer: Transfer | null;
};

type State = {
  entries: Set<Entry>;
  limits: DownloadLimits | null;
  // Raised by every saved change, so that a request that read older limits does not bring them back.
  limitsVersion: number;
  share?: { timer: NodeJS.Timeout; at: number };
  watch?: { timer: NodeJS.Timeout; at: number };
};

// The server entry sends downloads and route handlers end them; both load their own copy of this module,
// so the state is global.
const key = Symbol.for('leetnet.downloads');
const global = globalThis as typeof globalThis & { [key]?: State };
const state: State = global[key] ??= { entries: new Set(), limits: null, limitsVersion: 0 };

export const limitsVersion = () => state.limitsVersion;

// With `readAt`, limits that were only read; without it, limits an admin just saved. Both apply at once,
// also to downloads under way.
export function configureDownloads(limits: DownloadLimits, readAt?: number) {
  if (readAt === undefined) state.limitsVersion += 1;
  else if (readAt !== state.limitsVersion) return;
  state.limits = limits;
}

export type TrackedDownload = ReturnType<typeof trackDownload>;

// Registered before anything is looked up, so that no deletion, sign-out or withdrawn grant slips in unnoticed.
export function trackDownload(request: { fileId: string; token: string; tokenHash: Buffer }, response: ServerResponse) {
  const entry: Entry = {
    id: randomUUID(), fileId: request.fileId, token: request.token, tokenHash: request.tokenHash.toString('hex'),
    response, invalidations: 0, ended: false, transfer: null,
  };
  state.entries.add(entry);
  const done = () => remove(entry);
  // Also wakes a download that waits for bandwidth when the client goes away.
  response.once('close', done);
  return {
    // Looks up what the answer needs, again if a session, a right or the file changed meanwhile, and hands what is
    // outdated to `discard`. null: nothing to send. 'changing': it never held still long enough to decide.
    async lookUp<T>(
      find: () => Promise<T | null>, discard: (outdated: T) => Promise<unknown>,
    ): Promise<T | null | 'changing'> {
      for (let attempt = 0; attempt < lookUpAttempts; attempt += 1) {
        const seen = entry.invalidations;
        const found = await find();
        if (found === null || (entry.invalidations === seen && !entry.ended)) return found;
        await discard(found);
        if (entry.ended) return null;
      }
      return 'changing';
    },
    get ended() {
      return entry.ended;
    },
    // Takes the place for this answer, in one step with the check. 'too-many': the account has none left.
    start(
      of: { accountId: string; nickname: string; fileName: string; totalBytes: number; counted: boolean },
      limits: DownloadLimits,
    ): 'started' | 'too-many' {
      if (of.counted && admitDownload(countRunning(of.accountId), limits) !== 'admitted') return 'too-many';
      const now = performance.now();
      entry.transfer = {
        ...of, sentBytes: 0, startedAt: now, lastProgressAt: now, sampledBytes: 0, bytesPerSecond: null,
        credit: 0, wake: null,
      };
      if (of.counted) startTimers();
      return 'started';
    },
    // Passes the content on, a large one only as fast as its share of the bandwidth allows. What follows a
    // `yield` runs once the connection has taken the piece, so a reader that stands still makes no progress.
    async *pace(content: AsyncIterable<Buffer>) {
      const transfer = entry.transfer!;
      for await (let chunk of content) {
        while (chunk.length > 0) {
          if (transfer.counted && transfer.credit < 1) await new Promise<void>((resolve) => { transfer.wake = resolve; });
          if (entry.ended) return;
          const length = transfer.counted ? Math.min(chunk.length, Math.floor(transfer.credit)) : chunk.length;
          transfer.credit -= length;
          yield chunk.subarray(0, length);
          chunk = chunk.subarray(length);
          transfer.sentBytes += length;
          transfer.lastProgressAt = performance.now();
        }
      }
    },
    done() {
      response.off('close', done);
      done();
    },
  };
}

function remove(entry: Entry) {
  entry.ended = true;
  state.entries.delete(entry);
  entry.transfer?.wake?.();
  if (![...state.entries].some((other) => other.transfer?.counted)) stopTimers();
}

// A transfer under way breaks off: the connection closes before the announced length, so the client knows it
// does not have the file, and its place is free at once.
function breakOff(entry: Entry) {
  remove(entry);
  if (!entry.response.writableFinished) entry.response.destroy();
}

// A request that has not answered yet looks everything up again and then decides.
function end(matches: (entry: Entry) => boolean) {
  for (const entry of [...state.entries]) {
    if (!matches(entry)) continue;
    if (entry.transfer) breakOff(entry);
    else entry.invalidations += 1;
  }
}

export const endDownloads = (fileId: string) => end((entry) => entry.fileId === fileId);

export function endSessionDownloads(tokenHash: Buffer) {
  const hash = tokenHash.toString('hex');
  end((entry) => entry.tokenHash === hash);
}

// A request that has not answered yet has no account here; it finds its session gone on the second look.
export function endAccountDownloads(accountId: string, keepTokenHash?: Buffer) {
  const keep = keepTokenHash?.toString('hex');
  end((entry) => entry.tokenHash !== keep && (entry.transfer === null || entry.transfer.accountId === accountId));
}

// Every download, to check the rights again. `end` breaks it off or, before the answer, makes it look again.
export const openDownloads = () => [...state.entries].map((entry) => ({
  fileId: entry.fileId, token: entry.token, started: entry.transfer !== null, end: () => end((other) => other === entry),
}));

const countedEntries = () =>
  [...state.entries].flatMap((entry) => entry.transfer?.counted ? [{ entry, transfer: entry.transfer }] : []);

export const countRunning = (accountId: string) =>
  countedEntries().filter(({ transfer }) => transfer.accountId === accountId).length;

// The large downloads, the oldest first.
export function listCountedDownloads() {
  const now = performance.now();
  return countedEntries().sort((a, b) => a.transfer.startedAt - b.transfer.startedAt).map(({ entry, transfer }) => ({
    id: entry.id, fileName: transfer.fileName, nickname: transfer.nickname, totalBytes: transfer.totalBytes,
    sentBytes: transfer.sentBytes, bytesPerSecond: transfer.bytesPerSecond,
    runningSeconds: (now - transfer.startedAt) / 1000,
  }));
}

export function cancelDownload(id: string) {
  const found = countedEntries().find(({ entry }) => entry.id === id);
  if (found) breakOff(found.entry);
  return found !== undefined;
}

function startTimers() {
  if (!state.share) {
    state.share = { timer: setInterval(handOutBandwidth, tickMilliseconds), at: performance.now() };
    state.share.timer.unref();
  }
  if (!state.watch) {
    state.watch = { timer: setInterval(watchProgress, 1000), at: performance.now() };
    state.watch.timer.unref();
  }
}

function stopTimers() {
  clearInterval(state.share?.timer);
  clearInterval(state.watch?.timer);
  state.share = state.watch = undefined;
}

function handOutBandwidth() {
  const now = performance.now();
  // A late tick makes up for what it missed, but never more than a download may hold.
  const seconds = Math.min((now - state.share!.at) / 1000, creditSeconds);
  state.share!.at = now;
  const bandwidth = state.limits!.bandwidthMb * bytesPerMegabyte;
  const transfers = countedEntries().map(({ transfer }) => transfer);
  // A reader slower than its share keeps its credit and so asks for less; the rest goes to the others.
  const shares = shareBandwidth(bandwidth * seconds,
    transfers.map((transfer) => Math.max(bandwidth * creditSeconds - transfer.credit, 0)));
  transfers.forEach((transfer, index) => {
    transfer.credit += shares[index]!;
    if (transfer.credit >= 1 && transfer.wake) {
      transfer.wake();
      transfer.wake = null;
    }
  });
}

// Measures the speed of each download and ends those that stand still.
function watchProgress() {
  const now = performance.now();
  const seconds = (now - state.watch!.at) / 1000;
  state.watch!.at = now;
  const counted = countedEntries();
  for (const { transfer } of counted) {
    // A download younger than the interval is measured from its own start.
    transfer.bytesPerSecond = (transfer.sentBytes - transfer.sampledBytes)
      / Math.max(Math.min(seconds, (now - transfer.startedAt) / 1000), 0.001);
    transfer.sampledBytes = transfer.sentBytes;
  }
  const stalled = stalledDownloads(
    counted.map(({ entry, transfer }) => ({ entry, lastProgressAt: transfer.lastProgressAt })),
    now, downloadStallSeconds() * 1000,
  );
  for (const { entry } of stalled) breakOff(entry);
}
