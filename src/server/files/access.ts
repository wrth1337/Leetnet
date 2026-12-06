// Loads what categoryAccess() needs to decide on categories and the files in them.
import 'server-only';
import type pg from 'pg';
import { canAccessCategory } from '@/domain/file-permissions';
import { isEntityId } from '@/domain/entity-id';
import { getDatabasePool } from '../database';

type SessionActor = Omit<NonNullable<Parameters<typeof canAccessCategory>[0]>, 'active'>;

// A request is only ever served for an active account; readSession rejects all others.
export const fileActor = (account: SessionActor) => ({ ...account, active: true });

export type CategoryGrants = Parameters<typeof canAccessCategory>[1];

// SQL for the grants of the category with the given id column.
export const selectGrantsOf = (categoryId: string) => `
  COALESCE((
    SELECT json_agg(json_build_object('groupId', g.group_id::text, 'access', g.access))
    FROM file_category_grants g WHERE g.category_id = ${categoryId}
  ), '[]')`;

// null: no such category. `db` lets a use case read the grants inside its own transaction.
export async function loadCategory(id: string, db: Pick<pg.Pool, 'query'> = getDatabasePool()) {
  if (!isEntityId(id)) return null;
  const { rows: [category] } = await db.query<{ name: string; grants: CategoryGrants }>(
    `SELECT c.name, ${selectGrantsOf('c.id')} AS grants FROM file_categories c WHERE c.id = $1`, [id],
  );
  return category ?? null;
}
