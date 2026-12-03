import 'server-only';
import { isEntityId } from '@/domain/entity-id';
import { getDatabasePool } from './database';

// Pages and announcements share one id space (migration V011), so an old /posts/<id> address names at most one of them.
export async function resolveLegacyPostAddress(postId: string): Promise<string | null> {
  if (!isEntityId(postId)) return null;
  const { rows: [target] } = await getDatabasePool().query<{ path: string }>(
    `SELECT '/pages/' || id AS path FROM pages WHERE id = $1
     UNION ALL SELECT '/announcements/' || id FROM announcements WHERE id = $1`, [postId],
  );
  return target?.path ?? null;
}
