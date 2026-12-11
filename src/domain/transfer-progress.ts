// The line under an upload's progress bar: "1,2 GB von 19,8 GB · 85 MB/s · noch 4 Min.".
import { formatFileSize } from './file-size';
import type { Language } from './i18n/languages';
import { textsFor } from './i18n/texts';

function formatRemaining(language: Language, seconds: number) {
  const texts = textsFor(language).time;
  if (seconds < 60) return texts.remaining(texts.seconds(Math.max(Math.ceil(seconds), 1)));
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return texts.remaining(texts.minutes(minutes));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return texts.remaining(rest === 0 ? texts.hours(hours) : texts.both(texts.hours(hours), texts.minutes(rest)));
}

// `bytesPerSecond` is null as long as nothing is known about the speed.
export function describeProgress(language: Language, sentBytes: number, totalBytes: number, bytesPerSecond: number | null): string {
  const size = (bytes: number) => formatFileSize(language, bytes);
  const parts = [textsFor(language).files.sentOfTotal(size(sentBytes), size(totalBytes))];
  if (bytesPerSecond !== null && bytesPerSecond > 0) {
    parts.push(`${size(Math.round(bytesPerSecond))}/s`);
    if (sentBytes < totalBytes) parts.push(formatRemaining(language, (totalBytes - sentBytes) / bytesPerSecond));
  }
  return parts.join(' · ');
}
