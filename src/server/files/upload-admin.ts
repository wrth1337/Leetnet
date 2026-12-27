// What admins see and change about uploads.
import 'server-only';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { parseUploadMaxFileMb } from '@/domain/upload-reservation';
import { recordAdminEvent } from '../admin-events';
import { getDatabasePool, inTransaction } from '../database';

type Admin = Parameters<typeof canPerformGlobalAction>[0];

export async function readUploadMaxFileMb(db: Pick<ReturnType<typeof getDatabasePool>, 'query'> = getDatabasePool()): Promise<number> {
  const { rows: [installation] } = await db.query<{ maxFileMb: number }>(
    'SELECT upload_max_file_mb AS "maxFileMb" FROM installation WHERE singleton = true',
  );
  if (!installation) throw new Error('Installation has not been initialized.');
  return installation.maxFileMb;
}

export async function loadUploadMaxFileMb(account: Admin): Promise<'forbidden' | number> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  return readUploadMaxFileMb();
}

// Counts for uploads that begin from now on; open ones go on.
export async function saveUploadMaxFileMb(
  account: Admin & { id: string }, input: unknown,
): Promise<'forbidden' | 'invalid' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const maxFileMb = parseUploadMaxFileMb(input);
  if (maxFileMb === null) return 'invalid';
  await inTransaction(async (client) => {
    const { rowCount } = await client.query(
      'UPDATE installation SET upload_max_file_mb = $1 WHERE singleton = true AND upload_max_file_mb <> $1', [maxFileMb],
    );
    if (rowCount === 1) await recordAdminEvent(client, account, { action: 'setting.upload-limit-changed', details: { maxFileMb } });
  });
  return 'saved';
}
