'use client';

// The uploads of this browser tab, one after the other, as the pattern for every transfer: open a session,
// send chunks at their offset, finish. They live outside the React tree, because the sidebar changes pages
// without reloading and an upload must not end with the view that started it. An interrupted upload keeps its
// session and continues where the server stands; after a reload it continues once the same file is chosen again.
import { useSyncExternalStore } from 'react';
import { isSameUploadSource } from '@/domain/upload-source';

export type Upload = {
  key: number;
  // The server's upload, once it was opened.
  id?: string;
  name: string;
  categoryId: string;
  categoryName: string;
  size: number;
  lastModified: number;
  sentBytes: number;
  bytesPerSecond: number | null;
  // 'finishing': all bytes arrived; from here on it cannot be cancelled. 'interrupted': continues on request.
  // 'detached': opened before the page was loaded; continues once the same file is chosen again.
  status: 'queued' | 'uploading' | 'finishing' | 'done' | 'interrupted' | 'detached' | 'rejected';
  // Why the server rejected it, in the language of the account; none: the transfer failed without an answer.
  // `warning`: not the file's fault, the storage is full.
  message?: string;
  // A refusal of this page, which names its reason only: a folder, or a chosen file that does not continue the upload.
  problem?: 'folder' | 'other-file';
  warning?: boolean;
};

export type UploadTarget = { id: string; name: string };

// An unfinished upload of the account, as the server lists it.
export type OpenUpload = Pick<Upload, 'name' | 'categoryId' | 'categoryName' | 'size' | 'lastModified'> & {
  id: string;
  receivedBytes: number;
};

type State = { uploads: readonly Upload[]; collapsed: boolean };

const empty: State = { uploads: [], collapsed: false };
let state = empty;
const listeners = new Set<() => void>();
// The chosen file of each upload that has one.
const files = new Map<number, File>();
const waiting: number[] = [];
let current: { key: number; controller: AbortController } | null = null;
let running = false;
let nextKey = 0;
let adopted = false;

const isActive = ({ status }: Upload) => status === 'queued' || status === 'uploading' || status === 'finishing';
// Still open on the server, waiting for the account.
const isPaused = ({ status }: Upload) => status === 'interrupted' || status === 'detached';
export const canCancel = (upload: Upload) => upload.status !== 'finishing' && (isActive(upload) || isPaused(upload));

// The browser asks before leaving while something is still on its way.
const warn = (event: BeforeUnloadEvent) => event.preventDefault();

function publish(next: State) {
  state = next;
  if (state.uploads.some(isActive)) window.addEventListener('beforeunload', warn);
  else window.removeEventListener('beforeunload', warn);
  for (const listener of listeners) listener();
}

const find = (key: number) => state.uploads.find((upload) => upload.key === key);

const change = (key: number, fields: Partial<Upload>) =>
  publish({ ...state, uploads: state.uploads.map((upload) => upload.key === key ? { ...upload, ...fields } : upload) });

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const useUploads = () => useSyncExternalStore(subscribe, () => state, () => empty);

function add(fields: Omit<Upload, 'key' | 'sentBytes' | 'bytesPerSecond' | 'status'> & Partial<Upload>) {
  const key = (nextKey += 1);
  const upload: Upload = { key, sentBytes: 0, bytesPerSecond: null, status: 'queued', ...fields };
  publish({ uploads: [...state.uploads, upload], collapsed: false });
  return key;
}

function enqueue(key: number, file: File) {
  files.set(key, file);
  change(key, { status: 'queued', message: undefined, problem: undefined, warning: undefined });
  waiting.push(key);
  void run();
}

// A file that matches an upload opened before the page was loaded continues it instead of starting anew.
export function startUploads(target: UploadTarget, chosen: readonly File[]) {
  for (const file of chosen) {
    const open = state.uploads.find((upload) =>
      upload.status === 'detached' && upload.categoryId === target.id && isSameUploadSource(upload, file));
    const key = open?.key ?? add({
      name: file.name, categoryId: target.id, categoryName: target.name, size: file.size, lastModified: file.lastModified,
    });
    enqueue(key, file);
  }
}

export const rejectFolder = (target: UploadTarget, name: string) => add({
  name, categoryId: target.id, categoryName: target.name, size: 0, lastModified: 0,
  status: 'rejected', problem: 'folder',
});

export function resumeUpload(key: number) {
  const file = files.get(key);
  if (find(key)?.status === 'interrupted' && file) enqueue(key, file);
}

// The file chosen for an upload opened before the page was loaded.
export function chooseFileFor(key: number, file: File) {
  const upload = find(key);
  if (upload?.status !== 'detached') return;
  if (isSameUploadSource(upload, file)) enqueue(key, file);
  else change(key, { problem: 'other-file' });
}

// The open uploads the server knows, taken over once per page load.
export function adoptOpenUploads(open: readonly OpenUpload[]) {
  if (adopted) return;
  adopted = true;
  for (const { receivedBytes, ...upload } of open) {
    if (state.uploads.some(({ id }) => id === upload.id)) continue;
    add({ ...upload, sentBytes: receivedBytes, status: 'detached' });
  }
}

export function cancelUpload(key: number) {
  const upload = find(key);
  if (!upload || !canCancel(upload)) return;
  const index = waiting.indexOf(key);
  if (index >= 0) waiting.splice(index, 1);
  files.delete(key);
  // The transfer itself frees the session once it noticed.
  if (current?.key === key) current.controller.abort();
  else if (upload.id) void discard(upload.id);
  publish({ ...state, uploads: state.uploads.filter((candidate) => candidate.key !== key) });
}

export function dismissFinished() {
  const kept = state.uploads.filter((upload) => isActive(upload) || isPaused(upload));
  for (const key of files.keys()) if (!kept.some((upload) => upload.key === key)) files.delete(key);
  publish({ ...state, uploads: kept });
}

export const setCollapsed = (collapsed: boolean) => publish({ ...state, collapsed });

// After grants changed: a paused upload may have lost its upload right, and its partial content is gone then.
export async function recheckPausedUploads() {
  for (const upload of state.uploads.filter(isPaused)) {
    if (!upload.id) continue;
    try {
      const session = await request<Session>(`/files/uploads/${upload.id}`, {});
      if (session.fileId) change(upload.key, { status: 'done', sentBytes: upload.size });
    } catch (error) {
      // Still paused if the row changed meanwhile, for example because it was continued.
      if (error instanceof Refused && !error.resumable && find(upload.key)?.status === upload.status) reject(upload.key, error);
    }
  }
}

async function run() {
  if (running) return;
  running = true;
  try {
    for (let key = waiting.shift(); key !== undefined; key = waiting.shift()) await transfer(key);
  } finally {
    running = false;
  }
}

type Session = { id: string; receivedBytes: number; chunkBytes: number; fileId?: string };

// The server turned a request down; its message says why (empty without an answer). `resumable`: the upload stays open and can continue.
class Refused extends Error {
  readonly resumable: boolean;
  constructor(message: string, readonly status: number, readonly reason?: string, readonly receivedBytes?: number) {
    super(message);
    // Signed out, the area switched off, timed out or throttled: none of these is about the file.
    this.resumable = status >= 500 || [401, 408, 429].includes(status)
      || ['interrupted', 'busy', 'feature-off'].includes(reason ?? '');
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = await response.json().catch(() => null) as (T & { error?: string; reason?: string; receivedBytes?: number }) | null;
  if (!response.ok || !body) {
    throw new Refused(body?.error ?? '', response.status, body?.reason, body?.receivedBytes);
  }
  return body;
}

const discard = (id: string) => fetch(`/files/uploads/${id}`, { method: 'DELETE' }).catch(() => undefined);

// Refusals that go away once space or one of the account's uploads is freed.
const temporaryLimits = ['storage-full', 'too-many-uploads', 'upload-share'];

const reject = (key: number, error: Refused) =>
  change(key, { status: 'rejected', message: error.message || undefined, warning: temporaryLimits.includes(error.reason ?? '') });

async function transfer(key: number) {
  const file = files.get(key);
  const upload = find(key);
  if (!file || !upload) return;
  const controller = new AbortController();
  current = { key, controller };
  const { signal } = controller;
  let { id } = upload;
  try {
    change(key, { status: 'uploading', bytesPerSecond: null });
    // Not aborted: without the answer the session could not be removed again.
    const session = id
      ? await request<Session>(`/files/uploads/${id}`, {})
      : await request<Session>('/files/uploads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categoryId: upload.categoryId, name: file.name, size: file.size, type: file.type, lastModified: file.lastModified }),
      });
    if (!id) change(key, { id: (id = session.id) });
    // Finished already; only the answer got lost.
    if (session.fileId) {
      change(key, { status: 'done', sentBytes: file.size });
      return;
    }
    signal.throwIfAborted();
    change(key, { sentBytes: session.receivedBytes });
    const started = performance.now();
    const startedAt = session.receivedBytes;
    let offset = session.receivedBytes;
    while (offset < file.size) {
      const chunk = file.slice(offset, offset + session.chunkBytes);
      try {
        await request(`/files/uploads/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/octet-stream', 'Upload-Offset': String(offset) },
          body: chunk,
          signal,
        });
      } catch (error) {
        // The server already has this chunk, for example because only its answer got lost: continue from there.
        if (error instanceof Refused && error.reason === 'wrong-offset' && error.receivedBytes !== undefined) {
          offset = error.receivedBytes;
          continue;
        }
        throw error;
      }
      offset += chunk.size;
      change(key, { sentBytes: offset, bytesPerSecond: (offset - startedAt) / Math.max((performance.now() - started) / 1000, 0.001) });
    }
    signal.throwIfAborted();
    change(key, { status: 'finishing' });
    await request(`/files/uploads/${id}/complete`, { method: 'POST' });
    change(key, { status: 'done', sentBytes: file.size });
    files.delete(key);
  } catch (error) {
    if (signal.aborted) {
      if (id) await discard(id);
      return;
    }
    if (error instanceof Refused && !error.resumable) {
      // Frees what the server may still hold, for example after the storage ran full mid-way.
      if (id) void discard(id);
      files.delete(key);
      reject(key, error);
    } else {
      // Whatever does not refuse the file itself, such as a lost connection: the session stays and continues later.
      change(key, { status: 'interrupted', bytesPerSecond: null });
    }
  } finally {
    current = null;
  }
}
