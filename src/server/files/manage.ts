// Renaming, moving and deleting files. Every change checks the current grants of the file's category; afterwards
// every open catalog loads again.
import 'server-only';
import { rm } from 'node:fs/promises';
import type { PoolClient } from 'pg';
import type { GroupColor } from '@/domain/group-colors';
import { categoryGrantChanges } from '@/domain/category-grants';
import { isEntityId } from '@/domain/entity-id';
import { isFileName } from '@/domain/file-names';
import { isAdmin } from '@/domain/permissions';
import { canAccessCategory, canChangeFile, canMoveFile } from '@/domain/file-permissions';
import { recordAdminEvent } from '../admin-events';
import { getDatabasePool, inTransaction } from '../database';
import { publishToAll } from '../realtime/hub';
import { fileActor, selectGrantsOf, type CategoryGrants } from './access';
import { listCategories } from './categories';
import { recheckDownloads } from './download';
import { endDownloads } from './running-downloads';
import { contentPath } from './storage';

type Actor = Parameters<typeof fileActor>[0];

export type FileRejection = 'not-found' | 'forbidden' | 'invalid' | 'target-gone';

// No content in the event: every client reloads what it may see.
const filesChanged = () => publishToAll('files:changed', {});

type LockedFile = { id: string; name: string; categoryId: string; categoryName: string; uploaderId: string; storageKey: string; grants: CategoryGrants };

// Locks the file, so changes to it run one after the other. null: no such file.
async function lockFile(client: PoolClient, id: string) {
  if (!isEntityId(id)) return null;
  const { rows: [file] } = await client.query<LockedFile>(
    `SELECT f.id::text AS id, f.name, f.category_id::text AS "categoryId",
            (SELECT c.name FROM file_categories c WHERE c.id = f.category_id) AS "categoryName", f.uploader_id::text AS "uploaderId", f.storage_key AS "storageKey",
            ${selectGrantsOf('f.category_id')} AS grants
     FROM files f WHERE f.id = $1 FOR UPDATE`,
    [id],
  );
  return file ?? null;
}

// The file, if the account may rename and delete it. One it cannot see looks like one that does not exist.
async function lockOwnFile(client: PoolClient, actor: Actor, id: string): Promise<LockedFile | 'not-found' | 'forbidden'> {
  const file = await lockFile(client, id);
  if (!file || !canAccessCategory(fileActor(actor), file.grants, 'view')) return 'not-found';
  return canChangeFile(fileActor(actor), file, file.grants) ? file : 'forbidden';
}

export async function renameFile(actor: Actor, id: string, nameInput: unknown): Promise<FileRejection | 'saved'> {
  const name = typeof nameInput === 'string' ? nameInput.trim() : nameInput;
  if (!isFileName(name)) return 'invalid';
  const result = await inTransaction(async (client) => {
    const file = await lockOwnFile(client, actor, id);
    if (typeof file === 'string') return file;
    await client.query('UPDATE files SET name = $2 WHERE id = $1', [id, name]);
    return 'saved' as const;
  });
  if (result === 'saved') filesChanged();
  return result;
}

export async function moveFile(actor: Actor, id: string, categoryId: unknown): Promise<FileRejection | 'saved'> {
  if (!canMoveFile(fileActor(actor))) return 'forbidden';
  if (typeof categoryId !== 'string' || !isEntityId(categoryId)) return 'invalid';
  const result = await inTransaction(async (client) => {
    const file = await lockFile(client, id);
    if (!file) return 'not-found' as const;
    // Deleting the target waits for this move and then finds the file in it.
    const { rows: [target] } = await client.query<{ name: string }>(
      'SELECT name FROM file_categories WHERE id = $1 FOR SHARE', [categoryId],
    );
    if (!target) return 'target-gone' as const;
    if (file.categoryId === categoryId) return 'saved' as const;
    await client.query('UPDATE files SET category_id = $2 WHERE id = $1', [id, categoryId]);
    await recordAdminEvent(client, actor, {
      action: 'file.moved', target: file,
      details: { from: { id: file.categoryId, name: file.categoryName }, to: { id: categoryId, name: target.name } },
    });
    return 'saved' as const;
  });
  if (result === 'saved') {
    await recheckDownloads();
    filesChanged();
  }
  return result;
}

// The catalog entry goes first: from the commit on the file cannot be downloaded, whatever happens to its content.
export async function deleteFile(actor: Actor, id: string): Promise<FileRejection | 'deleted'> {
  let storageKey = '';
  const result = await inTransaction(async (client) => {
    const file = await lockOwnFile(client, actor, id);
    if (typeof file === 'string') return file;
    await client.query('DELETE FROM files WHERE id = $1', [id]);
    storageKey = file.storageKey;
    // Participants deleting their own files is no administration.
    if (isAdmin(actor)) {
      await recordAdminEvent(client, actor, {
        action: 'file.deleted', target: file, details: { category: { id: file.categoryId, name: file.categoryName } },
      });
    }
    return 'deleted' as const;
  });
  if (result !== 'deleted') return result;
  endDownloads(id);
  // The file is gone; content left behind only occupies space.
  await rm(contentPath(storageKey), { force: true })
    .catch((error: unknown) => console.error('Could not remove the content of a deleted file:', error));
  filesChanged();
  return result;
}

// Where an admin may move a file, and for each target whose access to the file changes.
export async function listMoveTargets(actor: Actor, id: string) {
  if (!canMoveFile(fileActor(actor))) return 'forbidden';
  if (!isEntityId(id)) return 'not-found';
  const db = getDatabasePool();
  const { rows: [file] } = await db.query<{ categoryId: string }>(
    'SELECT category_id::text AS "categoryId" FROM files WHERE id = $1', [id],
  );
  if (!file) return 'not-found';
  const [categories, { rows: groups }] = await Promise.all([
    listCategories(),
    db.query<{ id: string; name: string; color: GroupColor }>('SELECT id::text AS id, name, color FROM groups ORDER BY lower(name), id'),
  ]);
  const from = categories.find((category) => category.id === file.categoryId)?.grants ?? [];
  return {
    targets: categories.filter((category) => category.id !== file.categoryId)
      .map(({ id: targetId, name, grants }) => ({ id: targetId, name, changes: categoryGrantChanges(groups, from, grants) })),
  };
}

export type MoveTargets = Exclude<Awaited<ReturnType<typeof listMoveTargets>>, string>;
