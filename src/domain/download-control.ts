// Rules for large downloads: which count, how many one account may run, how the bandwidth is shared and when
// a download that no longer moves gives its place up.

import type { Language } from './i18n/languages';
import { textsFor } from './i18n/texts';

export const bytesPerMegabyte = 1_000_000;

export type DownloadLimits = {
  // For all large downloads together, in MB/s.
  bandwidthMb: number;
  maxPerAccount: number;
  // Files below this size are neither throttled nor counted.
  freeBelowMb: number;
};

// The same ranges as the database constraints.
export const downloadLimitRanges = {
  bandwidthMb: { min: 1, max: 10_000 },
  maxPerAccount: { min: 1, max: 20 },
  freeBelowMb: { min: 0, max: 1_000_000 },
} as const;

// null: a value is missing, not a whole number or outside its range.
export function parseDownloadLimits(input: Record<keyof DownloadLimits, unknown>): DownloadLimits | null {
  const parsed = {} as DownloadLimits;
  for (const key of Object.keys(downloadLimitRanges) as (keyof DownloadLimits)[]) {
    const text = typeof input[key] === 'string' ? input[key].trim() : '';
    const value = Number(text);
    const { min, max } = downloadLimitRanges[key];
    if (!/^\d+$/.test(text) || value < min || value > max) return null;
    parsed[key] = value;
  }
  return parsed;
}

export const isFreeDownload = (fileBytes: number, limits: DownloadLimits) =>
  fileBytes < limits.freeBelowMb * bytesPerMegabyte;

// `running` counts the large downloads the account has under way, range requests included.
export const admitDownload = (running: number, limits: DownloadLimits) =>
  running < limits.maxPerAccount ? 'admitted' as const : 'too-many' as const;

export const tooManyDownloadsMessage = (language: Language, maxPerAccount: number) => {
  const { tooManyDownloads } = textsFor(language).files.server;
  return maxPerAccount === 1 ? tooManyDownloads.one : tooManyDownloads.other(maxPerAccount);
};

// Max-min fair: equal shares, and what one download cannot take goes to the others.
// `demands` are the bytes each could take now; the result has the same order.
export function shareBandwidth(budget: number, demands: readonly number[]): number[] {
  const shares = demands.map(() => 0);
  const bySmallest = demands.map((demand, index) => ({ demand, index })).sort((a, b) => a.demand - b.demand);
  let left = budget;
  bySmallest.forEach(({ demand, index }, position) => {
    const share = Math.max(Math.min(demand, left / (bySmallest.length - position)), 0);
    shares[index] = share;
    left -= share;
  });
  return shares;
}

export function stalledDownloads<T extends { lastProgressAt: number }>(
  downloads: readonly T[], now: number, stallMilliseconds: number,
): T[] {
  return downloads.filter((download) => now - download.lastProgressAt >= stallMilliseconds);
}
