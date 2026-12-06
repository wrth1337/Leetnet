// What one account sees of files that are linked in a chat, decided by its current grants.
import 'server-only';
import { isEntityId } from '@/domain/entity-id';
import type { FileCard } from '@/domain/file-links';
import { canAccessCategory } from '@/domain/file-permissions';
import { getDatabasePool } from '../database';
import { fileActor, selectGrantsOf, type CategoryGrants } from './access';

type FileRow = { id: string; name: string; size: string; category: string; grants: CategoryGrants };

// One entry for every id; an id that no file has is 'missing'.
export async function loadFileCards(
  account: Parameters<typeof fileActor>[0], ids: readonly string[],
): Promise<Record<string, FileCard>> {
  const { rows } = await getDatabasePool().query<FileRow>(
    `SELECT f.id::text AS id, f.name, f.size_bytes AS size, c.name AS category,
       ${selectGrantsOf('f.category_id')} AS grants
     FROM files f JOIN file_categories c ON c.id = f.category_id WHERE f.id = ANY($1::bigint[])`,
    [ids.filter(isEntityId)],
  );
  const files = new Map(rows.map((row) => [row.id, row]));
  const actor = fileActor(account);
  return Object.fromEntries(ids.map((id): [string, FileCard] => {
    const file = files.get(id);
    if (!file) return [id, { state: 'missing' }];
    return [id, canAccessCategory(actor, file.grants, 'download')
      ? { state: 'available', name: file.name, sizeBytes: Number(file.size), category: file.category }
      : { state: 'forbidden' }];
  }));
}
