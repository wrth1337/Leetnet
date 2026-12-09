// The key figures of the administration for the home page. Only admins get them.
import 'server-only';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { getDatabasePool } from './database';
import { readStorageUsage } from './files/categories';

export type AdminOverview = {
  participants: { active: number; disabled: number };
  announcements: { active: number; withdrawn: number };
  chatRooms: number;
  storage: { usedBytes: number; freeBytes: number };
};

export async function loadAdminOverview(
  account: Parameters<typeof canPerformGlobalAction>[0],
): Promise<'forbidden' | AdminOverview> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const [counts, storage] = await Promise.all([
    getDatabasePool().query<Record<'active' | 'disabled' | 'published' | 'withdrawn' | 'rooms', number>>(
      `SELECT (SELECT count(*) FROM accounts WHERE status = 'active')::int AS active,
              (SELECT count(*) FROM accounts WHERE status = 'disabled')::int AS disabled,
              (SELECT count(*) FROM announcements WHERE withdrawn_at IS NULL)::int AS published,
              (SELECT count(*) FROM announcements WHERE withdrawn_at IS NOT NULL)::int AS withdrawn,
              (SELECT count(*) FROM chat_rooms)::int AS rooms`,
    ),
    // The same figures as the storage display of the file administration.
    readStorageUsage(),
  ]);
  const row = counts.rows[0]!;
  return {
    participants: { active: row.active, disabled: row.disabled },
    announcements: { active: row.published, withdrawn: row.withdrawn },
    chatRooms: row.rooms,
    storage,
  };
}
