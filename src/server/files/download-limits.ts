// The limits for large downloads as stored with the installation.
import 'server-only';
import type { DownloadLimits } from '@/domain/download-control';
import { getDatabasePool } from '../database';
import { configureDownloads, limitsVersion } from './running-downloads';

export async function readDownloadLimits(): Promise<DownloadLimits> {
  const readAt = limitsVersion();
  const { rows: [limits] } = await getDatabasePool().query<DownloadLimits>(
    `SELECT download_bandwidth_mb AS "bandwidthMb", download_max_per_account AS "maxPerAccount",
            download_free_below_mb AS "freeBelowMb"
     FROM installation WHERE singleton = true`,
  );
  if (!limits) throw new Error('Installation has not been initialized.');
  configureDownloads(limits, readAt);
  return limits;
}
