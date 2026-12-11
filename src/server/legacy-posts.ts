import 'server-only';
import { isEntityId } from '@/domain/entity-id';
import type { PageViewer } from '@/domain/page-permissions';
import { visibleAnnouncementSql } from './announcement-access';
import { getDatabasePool } from './database';
import { readablePageSql } from './page-read-access';

// Pages and announcements share one id space (migration V011), so an old /posts/<id> address names at most one of them.
export async function resolveLegacyPostAddress(viewer: PageViewer, postId: string): Promise<string | null> {
  if (!isEntityId(postId)) return null;
  const params: unknown[] = [postId];
  const { rows: [target] } = await getDatabasePool().query<{ path: string }>(
    `SELECT '/pages/' || id AS path FROM pages p WHERE id = $1 AND ${readablePageSql(viewer, 'p', params)}
     UNION ALL SELECT '/announcements/' || id FROM announcements n WHERE id = $1 AND ${visibleAnnouncementSql(viewer, 'n', params)}`,
    params,
  );
  return target?.path ?? null;
}
