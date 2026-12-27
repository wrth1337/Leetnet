// Managing file categories and their group grants. After a change every open catalogue loads again.
import 'server-only';
import { rm } from 'node:fs/promises';
import type { PoolClient } from 'pg';
import { isCategoryAccess } from '@/domain/category-grants';
import { normalizeCategoryName } from '@/domain/category-name';
import { isEntityId } from '@/domain/entity-id';
import type { CategoryAccess } from '@/domain/file-permissions';
import { hasSwitchableGrants } from '@/domain/group-protection';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { recordAdminEvent } from '../admin-events';
import { getDatabasePool, inTransaction } from '../database';
import { isAdminGroupSql } from '../groups';
import { publishToAll } from '../realtime/hub';
import { selectGrantsOf } from './access';
import { recheckDownloads } from './download';
import { freeBytes, partialPath } from './storage';

type Admin = Parameters<typeof canPerformGlobalAction>[0] & { id: string };

export type ManagedCategory = {
  id: string;
  name: string;
  fileCount: number;
  totalBytes: number;
  // Groups without a grant have no access.
  grants: { groupId: string; access: Exclude<CategoryAccess, 'none'> }[];
};

// In the order admins set; also the base of the catalogue, which filters by right.
// `counts: false` leaves the numbers out (zero) and does not read the files, for callers that only need the grants.
export async function listCategories({ counts = true } = {}): Promise<ManagedCategory[]> {
  const { rows } = await getDatabasePool().query<Omit<ManagedCategory, 'totalBytes'> & { totalBytes: string }>(
    `SELECT c.id::text AS id, c.name, ${counts
      ? `(SELECT count(*)::int FROM files f WHERE f.category_id = c.id)`
      : '0'} AS "fileCount",
            ${counts ? `(SELECT COALESCE(sum(f.size_bytes), 0)::text FROM files f WHERE f.category_id = c.id)` : "'0'"} AS "totalBytes",
            ${selectGrantsOf('c.id')} AS grants
     FROM file_categories c ORDER BY c.position, c.id`,
  );
  return rows.map((row) => ({ ...row, totalBytes: Number(row.totalBytes) }));
}

// What the file storage occupies, partial uploads and images of pages included, and what is free on its file system.
export async function readStorageUsage() {
  const { rows: [row] } = await getDatabasePool().query<{ used: string }>(
    `SELECT ((SELECT COALESCE(sum(size_bytes), 0) FROM files)
           + (SELECT COALESCE(sum(received_bytes), 0) FROM upload_sessions)
           + (SELECT COALESCE(sum(size_bytes), 0) FROM page_images))::text AS used`,
  );
  return { usedBytes: Number(row!.used), freeBytes: await freeBytes() };
}

// No content in the event: every client reloads what it may see.
const categoriesChanged = () => publishToAll('files:changed', {});

// The unique index on lower(name) decides concurrent and case-insensitive clashes.
const isDuplicate = (error: unknown) => (error as { code?: string }).code === '23505';

export async function createCategory(
  account: Admin, nameInput: unknown,
): Promise<'forbidden' | 'invalid' | 'duplicate' | { id: string }> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const name = normalizeCategoryName(nameInput);
  if (name === null) return 'invalid';
  try {
    const id = await inTransaction(async (client) => {
      const { rows: [created] } = await client.query<{ id: string }>(
        'INSERT INTO file_categories (name) VALUES ($1) RETURNING id::text AS id', [name],
      );
      await recordAdminEvent(client, account, { action: 'category.created', target: { id: created!.id, name } });
      return created!.id;
    });
    categoriesChanged();
    return { id };
  } catch (error) {
    if (isDuplicate(error)) return 'duplicate';
    throw error;
  }
}

// Locks the category, so changes to it run one after the other and no file is added meanwhile.
async function lockCategory(client: PoolClient, categoryId: string) {
  const { rows: [category] } = await client.query<{ id: string; name: string }>(
    'SELECT id::text AS id, name FROM file_categories WHERE id = $1 FOR UPDATE', [categoryId],
  );
  return category ?? null;
}

export async function renameCategory(
  account: Admin, categoryId: string, nameInput: unknown,
): Promise<'forbidden' | 'invalid' | 'not-found' | 'duplicate' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const name = normalizeCategoryName(nameInput);
  if (name === null) return 'invalid';
  if (!isEntityId(categoryId)) return 'not-found';
  try {
    const found = await inTransaction(async (client) => {
      const category = await lockCategory(client, categoryId);
      if (!category || category.name === name) return category !== null;
      await client.query('UPDATE file_categories SET name = $2 WHERE id = $1', [categoryId, name]);
      await recordAdminEvent(client, account, {
        action: 'category.renamed', target: { id: categoryId, name }, details: { from: category.name, to: name },
      });
      return true;
    });
    if (!found) return 'not-found';
  } catch (error) {
    if (isDuplicate(error)) return 'duplicate';
    throw error;
  }
  categoriesChanged();
  return 'saved';
}

// Swaps the position with the neighbour above or below. At either end nothing changes.
export async function moveCategory(
  account: Admin, categoryId: string, direction: unknown,
): Promise<'forbidden' | 'invalid' | 'not-found' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (direction !== 'up' && direction !== 'down') return 'invalid';
  const result = await inTransaction(async (client) => {
    // All rows, always in the same order, so concurrent moves run one after the other.
    await client.query('SELECT 1 FROM file_categories ORDER BY id FOR UPDATE');
    const { rows } = await client.query<{ id: string; position: string }>(
      'SELECT id::text AS id, position::text AS position FROM file_categories ORDER BY position, id',
    );
    const index = rows.findIndex((row) => row.id === categoryId);
    if (index < 0) return 'not-found' as const;
    const neighbour = rows[index + (direction === 'up' ? -1 : 1)];
    if (!neighbour) return 'saved' as const;
    await client.query(
      'UPDATE file_categories SET position = CASE id WHEN $1 THEN $2::bigint ELSE $4::bigint END WHERE id IN ($1, $3)',
      [categoryId, neighbour.position, neighbour.id, rows[index]!.position],
    );
    return 'saved' as const;
  });
  if (result === 'saved') categoriesChanged();
  return result;
}

export async function setCategoryGrant(
  account: Admin, categoryId: string, groupId: unknown, access: unknown,
): Promise<'forbidden' | 'invalid' | 'not-found' | 'admin-group' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (typeof groupId !== 'string' || !isEntityId(groupId) || !isCategoryAccess(access)) return 'invalid';
  if (!isEntityId(categoryId)) return 'not-found';
  const result = await inTransaction(async (client) => {
    const category = await lockCategory(client, categoryId);
    if (!category) return 'not-found' as const;
    const { rows: [group] } = await client.query<{ name: string; isAdminGroup: boolean }>(
      `SELECT g.name, ${isAdminGroupSql('g.id')} AS "isAdminGroup" FROM groups g WHERE g.id = $1 FOR SHARE`, [groupId],
    );
    if (!group) return 'not-found' as const;
    // Admins have every right in every category; single grants would suggest otherwise.
    if (!hasSwitchableGrants(group.isAdminGroup ? 'admin' : 'custom')) return 'admin-group' as const;
    const { rowCount } = access === 'none'
      ? await client.query('DELETE FROM file_category_grants WHERE category_id = $1 AND group_id = $2', [categoryId, groupId])
      : await client.query(
        `INSERT INTO file_category_grants (category_id, group_id, access) VALUES ($1, $2, $3)
         ON CONFLICT (category_id, group_id) DO UPDATE SET access = EXCLUDED.access
         WHERE file_category_grants.access <> EXCLUDED.access`,
        [categoryId, groupId, access],
      );
    if (rowCount) {
      await recordAdminEvent(client, account, {
        action: 'category.access-changed', target: category, details: { group: { id: groupId, name: group.name }, access },
      });
    }
    return 'saved' as const;
  });
  if (result === 'saved') {
    await recheckDownloads();
    categoriesChanged();
  }
  return result;
}

// Only an empty category goes. Its grants and unfinished uploads go with it by cascade.
export async function deleteCategory(
  account: Admin, categoryId: string,
): Promise<'forbidden' | 'not-found' | { fileCount: number } | 'deleted'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  if (!isEntityId(categoryId)) return 'not-found';
  let partials: string[] = [];
  const result = await inTransaction(async (client) => {
    // Uploads first, then the category: the same order in which finishing an upload locks them.
    const { rows: uploads } = await client.query<{ storageKey: string }>(
      'SELECT storage_key AS "storageKey" FROM upload_sessions WHERE category_id = $1 FOR UPDATE', [categoryId],
    );
    const category = await lockCategory(client, categoryId);
    if (!category) return 'not-found' as const;
    const { rows: [files] } = await client.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM files WHERE category_id = $1', [categoryId],
    );
    if (files!.count > 0) return { fileCount: files!.count };
    await client.query('DELETE FROM file_categories WHERE id = $1', [categoryId]);
    await recordAdminEvent(client, account, { action: 'category.deleted', target: category });
    partials = uploads.map((upload) => upload.storageKey);
    return 'deleted' as const;
  });
  if (result !== 'deleted') return result;
  // The category is gone; content left behind only occupies space.
  await Promise.all(partials.map((key) => rm(partialPath(key), { force: true })))
    .catch((error: unknown) => console.error('Could not remove the content of unfinished uploads:', error));
  categoriesChanged();
  return result;
}
