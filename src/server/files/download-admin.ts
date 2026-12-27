// What admins see and change about downloads, and whether an account has a place left.
import 'server-only';
import { admitDownload, isFreeDownload, parseDownloadLimits, type DownloadLimits } from '@/domain/download-control';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { recordAdminEvent } from '../admin-events';
import { inTransaction } from '../database';
import { findDownload } from './download';
import { readDownloadLimits } from './download-limits';
import { cancelDownload, configureDownloads, countRunning, listCountedDownloads } from './running-downloads';

type Admin = Parameters<typeof canPerformGlobalAction>[0];

export async function loadDownloadLimits(account: Admin): Promise<'forbidden' | DownloadLimits> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  return readDownloadLimits();
}

// Applies to the downloads under way as well, without a restart.
export async function saveDownloadLimits(
  account: Admin & { id: string }, input: Record<keyof DownloadLimits, unknown>,
): Promise<'forbidden' | 'invalid' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const limits = parseDownloadLimits(input);
  if (!limits) return 'invalid';
  const values = [limits.bandwidthMb, limits.maxPerAccount, limits.freeBelowMb];
  await inTransaction(async (client) => {
    const { rows: [installation] } = await client.query<{ same: boolean }>(
      `SELECT (download_bandwidth_mb, download_max_per_account, download_free_below_mb) = ($1, $2, $3) AS same
       FROM installation WHERE singleton = true FOR UPDATE`, values,
    );
    if (!installation) throw new Error('Installation has not been initialized.');
    if (installation.same) return;
    await client.query(
      `UPDATE installation SET download_bandwidth_mb = $1, download_max_per_account = $2, download_free_below_mb = $3
       WHERE singleton = true`, values,
    );
    await recordAdminEvent(client, account, { action: 'setting.download-limits-changed', details: limits });
  });
  configureDownloads(limits);
  return 'saved';
}

export function listRunningDownloads(account: Admin) {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  return listCountedDownloads();
}

export function cancelRunningDownload(account: Admin, id: string): 'forbidden' | 'not-found' | 'cancelled' {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  return cancelDownload(id) ? 'cancelled' : 'not-found';
}

// Asked before the browser starts a download, so that it is not started just to be refused. A file the account
// cannot download counts as ready: the download itself then shows why.
export async function checkDownloadSlot(
  account: Parameters<typeof findDownload>[0] & { id: string }, fileId: string,
): Promise<{ ready: true } | { ready: false; maxPerAccount: number }> {
  const file = await findDownload(account, fileId);
  if (!file) return { ready: true };
  const limits = await readDownloadLimits();
  if (isFreeDownload(Number(file.size), limits) || admitDownload(countRunning(account.id), limits) === 'admitted') {
    return { ready: true };
  }
  return { ready: false, maxPerAccount: limits.maxPerAccount };
}
