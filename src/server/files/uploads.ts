// Resumable uploads in chunks: create a session, append chunks at their offset, then finish or cancel.
// A session is never a catalog entry. Its content is only ever the chunks that arrived completely.
import 'server-only';
import { createHash, randomUUID, type Hash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type pg from 'pg';
import { canAccessCategory } from '@/domain/file-permissions';
import { isFileName, normalizeMimeType } from '@/domain/file-names';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { bytesPerMegabyte } from '@/domain/download-control';
import { decideUploadReservation } from '@/domain/upload-reservation';
import { readAccountGroups } from '../accounts/sessions';
import { getDatabasePool, inTransaction } from '../database';
import { publishToAll } from '../realtime/hub';
import { fileActor, loadCategory, selectGrantsOf, type CategoryGrants } from './access';
import {
  contentPath, freeBytes, partialDirectory, partialPath, reservedBytes, uploadAccountSharePercent, uploadChunkBytes,
  uploadExpiryHours, uploadMaxOpen, uploadUnstartedMinutes,
} from './storage';
import { readUploadMaxFileMb } from './upload-admin';

type Actor = Parameters<typeof fileActor>[0];

export type UploadRejection =
  | { rejected: 'not-found' | 'invalid' | 'busy' | 'incomplete' | 'interrupted' | 'category-gone' }
  | { rejected: 'no-upload-right'; categoryName: string }
  | { rejected: 'storage-full'; neededBytes: number; freeBytes: number }
  | { rejected: 'file-too-large'; neededBytes: number; maxBytes: number }
  | { rejected: 'too-many-uploads'; maxOpen: number }
  | { rejected: 'upload-share'; pendingBytes: number; limitBytes: number }
  | { rejected: 'wrong-offset'; receivedBytes: number };

// `fileId`: the upload is finished; the answer to finishing it may have got lost.
export type UploadState = { id: string; size: number; receivedBytes: number; chunkBytes: number; fileId?: string };

// A chunk without any data for this long is given up, so that a dead connection does not keep the upload busy.
const idleMilliseconds = 30_000;
// A partial content without a session is only freed after this long: creating an upload writes the file first.
const orphanGraceMilliseconds = 60 * 60 * 1000;

// The checksum over the first `offset` received bytes.
type Checksum = { offset: number; hash: Hash };

// Next.js may load this module once per route, and the server entry once more, so what must be shared lives in
// a global registry. `catchUps`: the checksum is being rebuilt from the partial content, after a restart.
type Registry = { busy: Set<string>; hashes: Map<string, Checksum>; catchUps: Map<string, Promise<void>> };
const key = Symbol.for('leetnet.uploads');
const global = globalThis as typeof globalThis & { [key]?: Registry };
const registry = global[key] ??= { busy: new Set(), hashes: new Map(), catchUps: new Map() };

// Chunks and finishing of one upload run one at a time.
async function exclusively<T>(id: string, work: () => Promise<T>): Promise<T | { rejected: 'busy' }> {
  if (registry.busy.has(id)) return { rejected: 'busy' };
  registry.busy.add(id);
  try {
    return await work();
  } finally {
    registry.busy.delete(id);
  }
}

const isUploadId = (id: string) => /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);

type Session = {
  id: string;
  categoryId: string;
  fileName: string;
  mimeType: string;
  storageKey: string;
  size: number;
  receivedBytes: number;
};

// Only the account that opened an upload finds it.
async function loadSession(
  id: string, accountId: string, db: Pick<pg.Pool, 'query'> = getDatabasePool(), lock = '',
): Promise<Session | null> {
  if (!isUploadId(id)) return null;
  const { rows: [row] } = await db.query<Omit<Session, 'size' | 'receivedBytes'> & { size: string; receivedBytes: string }>(
    `SELECT id, category_id::text AS "categoryId", file_name AS "fileName", mime_type AS "mimeType",
            storage_key AS "storageKey", declared_size AS size, received_bytes AS "receivedBytes"
     FROM upload_sessions WHERE id = $1 AND account_id = $2 ${lock}`,
    [id, accountId],
  );
  return row ? { ...row, size: Number(row.size), receivedBytes: Number(row.receivedBytes) } : null;
}

// The file a finished upload of this account became.
async function finishedFile(id: string, accountId: string) {
  if (!isUploadId(id)) return null;
  const { rows: [file] } = await getDatabasePool().query<{ fileId: string; size: string }>(
    'SELECT id::text AS "fileId", size_bytes AS size FROM files WHERE upload_id = $1 AND uploader_id = $2',
    [id, accountId],
  );
  return file ? { fileId: file.fileId, size: Number(file.size) } : null;
}

// Removes a session together with its partial content. `unchangedSince`: only if no chunk arrived meanwhile, as the
// text of its last activity, which keeps the microseconds a Date would lose.
async function discard(session: Pick<Session, 'id' | 'storageKey'>, unchangedSince?: string) {
  const { rowCount } = await getDatabasePool().query(
    'DELETE FROM upload_sessions WHERE id = $1 AND ($2::timestamptz IS NULL OR last_activity_at = $2)',
    [session.id, unchangedSince ?? null],
  );
  if (unchangedSince && rowCount !== 1) return false;
  await removePartial(session);
  return true;
}

async function removePartial({ id, storageKey }: Pick<Session, 'id' | 'storageKey'>) {
  registry.hashes.delete(id);
  registry.catchUps.delete(id);
  await rm(partialPath(storageKey), { force: true });
  // A crash while finishing can leave the complete content already moved; no file took it over.
  const { rowCount } = await getDatabasePool().query('SELECT 1 FROM files WHERE storage_key = $1', [storageKey]);
  if (rowCount === 0) await rm(contentPath(storageKey), { force: true });
}

// After a crash between moving the content and the commit, the content is back where finishing expects it.
async function recoverMovedContent(storageKey: string) {
  if (await partialSize(storageKey) !== -1) return;
  const { rowCount } = await getDatabasePool().query('SELECT 1 FROM files WHERE storage_key = $1', [storageKey]);
  if (rowCount !== 0) return;
  await rename(contentPath(storageKey), partialPath(storageKey)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
}

// -1: no partial content at all.
const partialSize = (storageKey: string) => stat(partialPath(storageKey)).then((file) => file.size, (error: NodeJS.ErrnoException) => {
  if (error.code === 'ENOENT') return -1;
  throw error;
});

// The session, if the account may still upload there. Without that right the upload ends here.
async function openUpload(actor: Actor, id: string): Promise<Session | UploadRejection> {
  const session = await loadSession(id, String(actor.id));
  if (!session) return { rejected: 'not-found' };
  const category = await loadCategory(session.categoryId);
  if (!category) return { rejected: 'category-gone' };
  if (!canAccessCategory(fileActor(actor), category.grants, 'upload')) {
    await discard(session);
    return { rejected: 'no-upload-right', categoryName: category.name };
  }
  return session;
}

const state = ({ id, size, receivedBytes }: Pick<Session, 'id' | 'size' | 'receivedBytes'>): UploadState =>
  ({ id, size, receivedBytes, chunkBytes: uploadChunkBytes() });

export type NewUpload = { categoryId: unknown; name: unknown; size: unknown; type: unknown; lastModified: unknown };

// The last millisecond of the year 9999.
const latestTime = 253_402_300_799_999;

// Rights and free space are checked before any data is accepted.
export async function createUpload(actor: Actor, input: NewUpload): Promise<UploadState | UploadRejection> {
  const { categoryId, name, size, type, lastModified } = input;
  if (typeof categoryId !== 'string' || !isFileName(name)
    || typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0
    || typeof lastModified !== 'number' || !Number.isSafeInteger(lastModified) || lastModified < 0 || lastModified > latestTime) {
    return { rejected: 'invalid' };
  }
  const category = await loadCategory(categoryId);
  // A category the account cannot see looks like one that does not exist.
  if (!category || !canAccessCategory(fileActor(actor), category.grants, 'view')) return { rejected: 'not-found' };
  if (!canAccessCategory(fileActor(actor), category.grants, 'upload')) {
    return { rejected: 'no-upload-right', categoryName: category.name };
  }

  const storageKey = randomUUID();
  try {
    return await inTransaction(async (client): Promise<UploadState | UploadRejection> => {
      // One upload is admitted at a time, so two cannot claim the same free space or pass an account's limit.
      await client.query("SELECT pg_advisory_xact_lock(hashtext('leetnet.upload-space'))");
      const { rows: [open] } = await client.query<{ pending: string; ownPending: string; ownOpen: number }>(
        `SELECT COALESCE(sum(declared_size - received_bytes), 0)::text AS pending,
                COALESCE(sum(declared_size - received_bytes) FILTER (WHERE account_id = $1), 0)::text AS "ownPending",
                count(*) FILTER (WHERE account_id = $1)::int AS "ownOpen"
         FROM upload_sessions`,
        [actor.id],
      );
      const decision = decideUploadReservation({
        size,
        maxFileBytes: await readUploadMaxFileMb(client) * bytesPerMegabyte,
        freeBytes: await freeBytes(),
        keepFreeBytes: reservedBytes(),
        ownOpen: open!.ownOpen,
        ownPending: Number(open!.ownPending),
        othersPending: Number(open!.pending) - Number(open!.ownPending),
        maxOpen: uploadMaxOpen(),
        sharePercent: uploadAccountSharePercent(),
      });
      if (!decision.allowed) {
        if (decision.reason === 'file-too-large') return { rejected: decision.reason, neededBytes: size, maxBytes: decision.maxBytes };
        if (decision.reason === 'storage-full') {
          return { rejected: decision.reason, neededBytes: decision.neededBytes, freeBytes: decision.availableBytes };
        }
        if (decision.reason === 'too-many-uploads') return { rejected: decision.reason, maxOpen: decision.maxOpen };
        return { rejected: decision.reason, pendingBytes: decision.pendingBytes, limitBytes: decision.limitBytes };
      }

      await writeFile(partialPath(storageKey), '', { flag: 'wx' });
      const { rows: [session] } = await client.query<{ id: string }>(
        `INSERT INTO upload_sessions
           (account_id, category_id, file_name, mime_type, storage_key, source_last_modified, declared_size)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [actor.id, categoryId, name, normalizeMimeType(type), storageKey, new Date(lastModified), size],
      );
      return state({ id: session!.id, size, receivedBytes: 0 });
    });
  } catch (error) {
    await rm(partialPath(storageKey), { force: true });
    throw error;
  }
}

// Where an upload stands, to continue it; also after it was finished.
export async function readUpload(actor: Actor, id: string): Promise<UploadState | UploadRejection> {
  const session = await openUpload(actor, id);
  if (!('rejected' in session)) return state(session);
  const finished = session.rejected === 'not-found' && await finishedFile(id, String(actor.id));
  return finished ? { ...state({ id, size: finished.size, receivedBytes: finished.size }), fileId: finished.fileId } : session;
}

export type OpenUpload = {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  size: number;
  lastModified: number;
  receivedBytes: number;
};

// The unfinished uploads of an account, to continue them after the page was loaded again. Uploads into a category
// the account may no longer upload to end here.
export async function listOpenUploads(actor: Actor): Promise<OpenUpload[]> {
  const { rows } = await getDatabasePool().query<Omit<OpenUpload, 'size' | 'lastModified' | 'receivedBytes'> & {
    storageKey: string; size: string; lastModified: string; receivedBytes: string; grants: CategoryGrants;
  }>(
    `SELECT s.id, s.category_id::text AS "categoryId", c.name AS "categoryName", s.file_name AS name,
            s.storage_key AS "storageKey", s.declared_size AS size, s.received_bytes AS "receivedBytes",
            (extract(epoch FROM s.source_last_modified) * 1000)::bigint AS "lastModified", ${selectGrantsOf('c.id')} AS grants
     FROM upload_sessions s JOIN file_categories c ON c.id = s.category_id
     WHERE s.account_id = $1 ORDER BY s.created_at, s.id`,
    [actor.id],
  );
  const open: OpenUpload[] = [];
  for (const { storageKey, grants, size, lastModified, receivedBytes, ...upload } of rows) {
    if (canAccessCategory(fileActor(actor), grants, 'upload')) {
      open.push({ ...upload, size: Number(size), lastModified: Number(lastModified), receivedBytes: Number(receivedBytes) });
    } else if (!registry.busy.has(upload.id)) {
      await discard({ id: upload.id, storageKey });
    }
  }
  return open;
}

// Brings the checksum up to `target` bytes by reading the partial content, after a restart lost the running one.
// Runs in the background while chunks keep arriving; the bytes before `target` never change again.
function catchUp(id: string, storageKey: string, target: number): Promise<void> {
  const previous = registry.catchUps.get(id) ?? Promise.resolve();
  const tracked: Promise<void> = previous.then(async () => {
    const known = registry.hashes.get(id);
    let offset = known?.offset ?? 0;
    // A copy: reading that breaks off must leave the stored checksum as it was.
    const hash = known?.hash.copy() ?? createHash('sha256');
    if (offset < target) {
      for await (const chunk of createReadStream(partialPath(storageKey), { start: offset, end: target - 1 })) {
        hash.update(chunk as Buffer);
        offset += (chunk as Buffer).length;
      }
      if (offset !== target) throw new Error('The partial content is shorter than recorded.');
    }
    // Cancelled meanwhile: nothing to keep.
    if (registry.catchUps.get(id) === tracked) registry.hashes.set(id, { offset, hash });
  }).finally(() => {
    if (registry.catchUps.get(id) === tracked) registry.catchUps.delete(id);
  });
  registry.catchUps.set(id, tracked);
  return tracked;
}

export type Chunk = { offset: number; length: number; body: ReadableStream<Uint8Array> | null };

// Writes one chunk. It counts only once it arrived completely; otherwise the same offset is sent again.
export function appendChunk(actor: Actor, id: string, { offset, length, body }: Chunk): Promise<UploadState | UploadRejection> {
  return exclusively<UploadState | UploadRejection>(id, async () => {
    const session = await openUpload(actor, id);
    if ('rejected' in session) return session;
    if (offset !== session.receivedBytes) return { rejected: 'wrong-offset', receivedBytes: session.receivedBytes };
    if (!body || !Number.isSafeInteger(length) || length < 1 || length > uploadChunkBytes() || offset + length > session.size) {
      return { rejected: 'invalid' };
    }
    // Shorter than recorded, for example after restoring a backup: what is missing cannot be sent again.
    if (await partialSize(session.storageKey) < session.receivedBytes) {
      await discard(session);
      return { rejected: 'not-found' };
    }

    // The checksum grows with the chunk only while it is complete up to here. A copy: an interrupted chunk must
    // leave it as it was. Otherwise the chunk is only written and the checksum read up from disk afterwards.
    const known = registry.hashes.get(id);
    const inline = !registry.catchUps.has(id) && (known ? known.offset === offset : offset === 0);
    const hash = inline ? known?.hash.copy() ?? createHash('sha256') : null;
    const source = Readable.fromWeb(body as import('node:stream/web').ReadableStream);
    const idle = setTimeout(() => source.destroy(new Error('No data arrived.')), idleMilliseconds);
    let written = 0;
    const measure = new Transform({
      transform(data: Buffer, _encoding, done) {
        idle.refresh();
        written += data.length;
        if (written > length) return done(new Error('The chunk is longer than announced.'));
        hash?.update(data);
        done(null, data);
      },
    });
    try {
      // `flush`: the bytes are on disk before they are recorded as received.
      await pipeline(source, measure, createWriteStream(partialPath(session.storageKey), { flags: 'r+', start: offset, flush: true }));
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      // Cancelled before the partial content was opened.
      if (code === 'ENOENT') return { rejected: 'not-found' };
      if (code === 'ENOSPC' || code === 'EDQUOT') return { rejected: 'storage-full', neededBytes: session.size - offset, freeBytes: await freeBytes() };
      // Errors of the storage itself carry the failed system call; the others mean the request broke off.
      if ((error as NodeJS.ErrnoException).syscall) throw error;
      return { rejected: 'interrupted' };
    } finally {
      clearTimeout(idle);
    }
    if (written !== length) return { rejected: 'interrupted' };

    const receivedBytes = offset + length;
    const { rowCount } = await getDatabasePool().query(
      `UPDATE upload_sessions SET received_bytes = $3, last_activity_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND received_bytes = $2`,
      [id, offset, receivedBytes],
    );
    // Cancelled while the chunk was on its way.
    if (rowCount !== 1) return { rejected: 'not-found' };
    if (hash) {
      registry.hashes.set(id, { offset: receivedBytes, hash });
    } else {
      catchUp(id, session.storageKey, receivedBytes).catch((error: unknown) => {
        // Finishing reads the checksum up again and decides then.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Could not rebuild the checksum of an upload:', error);
      });
    }
    return state({ ...session, receivedBytes });
  });
}

// Turns a completely received upload into a file: the session goes and the file appears in one transaction.
// Finishing again, after the answer got lost, names the same file.
export function finishUpload(actor: Actor, id: string): Promise<{ fileId: string } | UploadRejection> {
  return exclusively<{ fileId: string } | UploadRejection>(id, async () => {
    const received = await openUpload(actor, id);
    if ('rejected' in received) {
      const finished = received.rejected === 'not-found' && await finishedFile(id, String(actor.id));
      return finished ? { fileId: finished.fileId } : received;
    }
    if (received.receivedBytes !== received.size) return { rejected: 'incomplete' };
    await recoverMovedContent(received.storageKey);
    if (await partialSize(received.storageKey) !== received.size) {
      await discard(received);
      return { rejected: 'not-found' };
    }
    try {
      await catchUp(id, received.storageKey, received.size);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return { rejected: 'not-found' };
    }
    // Cancelled while the checksum was read up.
    const checksum = registry.hashes.get(id);
    if (checksum?.offset !== received.size) return { rejected: 'not-found' };
    const digest = checksum.hash.copy().digest();

    let moved = false;
    let result: { fileId: string } | UploadRejection;
    try {
      result = await inTransaction(async (client): Promise<{ fileId: string } | UploadRejection> => {
        // Cancelled meanwhile, or the category is gone and took the session with it.
        const session = await loadSession(id, String(actor.id), client, 'FOR UPDATE');
        if (!session) return { rejected: 'not-found' };
        // A grant or membership revoked from here on waits for this commit, so the decision below holds until the
        // file exists. The groups are read again for the same reason. The locks follow the order of those who
        // change them, or the two would block each other for good: the category before its grants (the insert below
        // needs it anyway), memberships before the grants that go with a deleted group.
        await client.query('SELECT 1 FROM file_categories WHERE id = $1 FOR KEY SHARE', [session.categoryId]);
        await client.query('SELECT 1 FROM group_memberships WHERE account_id = $1 FOR SHARE', [actor.id]);
        await client.query('SELECT 1 FROM file_category_grants WHERE category_id = $1 FOR SHARE', [session.categoryId]);
        const current = (await readAccountGroups([String(actor.id)], client)).get(String(actor.id)) ?? null;
        const category = await loadCategory(session.categoryId, client);
        if (!category) return { rejected: 'category-gone' };
        if (!canAccessCategory(current, category.grants, 'upload')) {
          return { rejected: 'no-upload-right', categoryName: category.name };
        }
        await rename(partialPath(session.storageKey), contentPath(session.storageKey));
        moved = true;
        const { rows: [file] } = await client.query<{ id: string }>(
          `INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id, upload_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id::text AS id`,
          [session.categoryId, session.fileName, session.storageKey, session.size, session.mimeType, digest, actor.id, id],
        );
        await client.query('DELETE FROM upload_sessions WHERE id = $1', [id]);
        return { fileId: file!.id };
      });
    } catch (error) {
      if (moved) await moveBack(received.storageKey);
      throw error;
    }
    if ('rejected' in result) {
      if (result.rejected === 'no-upload-right') await discard(received);
      return result;
    }
    registry.hashes.delete(id);
    // No content in the event: every client reloads what it may see.
    publishToAll('files:changed', {});
    return result;
  });
}

// The upload can be finished again. If the commit may have happened after all, the content stays where it is.
async function moveBack(storageKey: string) {
  try {
    const { rowCount } = await getDatabasePool().query('SELECT 1 FROM files WHERE storage_key = $1', [storageKey]);
    if (rowCount === 0) await rename(contentPath(storageKey), partialPath(storageKey));
  } catch (error) {
    console.error('Could not move the content of a failed upload back:', error);
  }
}

// Removes the session and frees its partial content, also while a chunk is on its way. `accountId`: only an upload
// of this account.
async function endSession(id: string, accountId: string | null): Promise<boolean> {
  if (!isUploadId(id)) return false;
  const { rows: [session] } = await getDatabasePool().query<{ storageKey: string }>(
    `DELETE FROM upload_sessions WHERE id = $1 AND ($2::bigint IS NULL OR account_id = $2)
     RETURNING storage_key AS "storageKey"`,
    [id, accountId],
  );
  if (!session) return false;
  await removePartial({ id, storageKey: session.storageKey });
  return true;
}

export async function cancelUpload(actor: Actor, id: string): Promise<{ cancelled: true } | UploadRejection> {
  return await endSession(id, String(actor.id)) ? { cancelled: true } : { rejected: 'not-found' };
}

// For switching off the file area: every started upload of every account goes.
export async function discardOpenUploads(): Promise<void> {
  const { rows } = await getDatabasePool().query<{ id: string }>('SELECT id FROM upload_sessions');
  for (const { id } of rows) await endSession(id, null);
}

type Admin = Parameters<typeof canPerformGlobalAction>[0];

export type AccountUpload = {
  id: string;
  name: string;
  categoryName: string;
  nickname: string;
  size: number;
  receivedBytes: number;
  lastActivityAt: Date;
};

// The unfinished uploads of all accounts, for admins; the longest idle first.
export async function listAllOpenUploads(account: Admin): Promise<'forbidden' | AccountUpload[]> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const { rows } = await getDatabasePool().query<Omit<AccountUpload, 'size' | 'receivedBytes'> & {
    size: string; receivedBytes: string;
  }>(
    `SELECT s.id, s.file_name AS name, c.name AS "categoryName", a.nickname, s.declared_size AS size,
            s.received_bytes AS "receivedBytes", s.last_activity_at AS "lastActivityAt"
     FROM upload_sessions s
     JOIN accounts a ON a.id = s.account_id
     JOIN file_categories c ON c.id = s.category_id
     ORDER BY s.last_activity_at, s.id`,
  );
  return rows.map((row) => ({ ...row, size: Number(row.size), receivedBytes: Number(row.receivedBytes) }));
}

export async function cancelUploadAsAdmin(account: Admin, id: string): Promise<'forbidden' | 'not-found' | 'cancelled'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  return await endSession(id, null) ? 'cancelled' : 'not-found';
}

const isStorageKey = isUploadId;

// Frees what no upload will finish: sessions without a chunk for longer than LEETNET_UPLOAD_EXPIRY_HOURS, sessions
// that never received one for longer than LEETNET_UPLOAD_UNSTARTED_MINUTES, sessions whose account may no longer
// upload there, and partial contents no session refers to (after a crash or restoring
// a backup). Runs at startup and then periodically; a transfer in progress is left alone.
export async function sweepUploads(): Promise<void> {
  const db = getDatabasePool();
  const { rows: sessions } = await db.query<{
    id: string; storageKey: string; accountId: string; lastActivity: string; expired: boolean; grants: CategoryGrants;
  }>(
    `SELECT s.id, s.storage_key AS "storageKey", s.account_id::text AS "accountId", s.last_activity_at::text AS "lastActivity",
            s.last_activity_at < CURRENT_TIMESTAMP - make_interval(hours => $1)
              OR (s.received_bytes = 0 AND s.last_activity_at < CURRENT_TIMESTAMP - make_interval(mins => $2)) AS expired,
            ${selectGrantsOf('s.category_id')} AS grants
     FROM upload_sessions s`,
    [uploadExpiryHours(), uploadUnstartedMinutes()],
  );
  const accounts = await readAccountGroups([...new Set(sessions.map(({ accountId }) => accountId))]);
  for (const session of sessions) {
    if (registry.busy.has(session.id)) continue;
    if (session.expired || !canAccessCategory(accounts.get(session.accountId) ?? null, session.grants, 'upload')) {
      await discard(session, session.lastActivity);
    }
  }

  // Listed before the references are read: a partial content that appears afterwards is not judged on old ones.
  // Complete contents are never removed here: against an empty or wrong database that would empty the storage.
  const partial = (await readdir(partialDirectory())).filter(isStorageKey);
  const { rows } = await db.query<{ storageKey: string }>(
    'SELECT storage_key AS "storageKey" FROM upload_sessions UNION ALL SELECT storage_key FROM files',
  );
  const referenced = new Set(rows.map(({ storageKey }) => storageKey));
  for (const storageKey of partial.filter((name) => !referenced.has(name))) {
    // A new upload writes its partial content just before its session.
    const { mtimeMs } = await stat(partialPath(storageKey)).catch(() => ({ mtimeMs: Date.now() }));
    if (Date.now() - mtimeMs > orphanGraceMilliseconds) await rm(partialPath(storageKey), { force: true });
  }
}
