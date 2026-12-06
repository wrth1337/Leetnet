// The line under an upload's progress bar: "1,2 GB von 19,8 GB · 85 MB/s · noch 4 Min.".
import { formatFileSize } from './file-size';

function formatRemaining(seconds: number) {
  if (seconds < 60) return `noch ${Math.max(Math.ceil(seconds), 1)} s`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `noch ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `noch ${hours} Std.` : `noch ${hours} Std. ${rest} Min.`;
}

// `bytesPerSecond` is null as long as nothing is known about the speed.
export function describeProgress(sentBytes: number, totalBytes: number, bytesPerSecond: number | null): string {
  const parts = [`${formatFileSize(sentBytes)} von ${formatFileSize(totalBytes)}`];
  if (bytesPerSecond !== null && bytesPerSecond > 0) {
    parts.push(`${formatFileSize(Math.round(bytesPerSecond))}/s`);
    if (sentBytes < totalBytes) parts.push(formatRemaining((totalBytes - sentBytes) / bytesPerSecond));
  }
  return parts.join(' · ');
}
