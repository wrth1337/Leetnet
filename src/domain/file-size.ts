// A size for people: decimal units and one decimal place below 100 ("1,2 KB" / "1.2 KB", "19,8 GB", "512 MB").
import { localeOf, type Language } from './i18n/languages';
import { plural } from './i18n/plural';
import { textsFor } from './i18n/texts';

const units = ['KB', 'MB', 'GB', 'TB', 'PB'];

const oneDecimal = (language: Language) =>
  new Intl.NumberFormat(localeOf(language), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const wholeNumber = (language: Language) => new Intl.NumberFormat(localeOf(language), { maximumFractionDigits: 0 });

export function formatFileSize(language: Language, bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  let value = bytes / 1000;
  let unit = 0;
  // 999 950 bytes would round to "1000 KB".
  while (Math.round(value) >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const number = Math.round(value * 10) < 1000 ? oneDecimal(language) : wholeNumber(language);
  return `${number.format(value)} ${units[unit]}`;
}

// The exact size, for tooltips: "19.812.345.678 Bytes" / "19,812,345,678 bytes".
export const formatExactBytes = (language: Language, bytes: number) =>
  plural(language, bytes, textsFor(language).files.exactBytes)(wholeNumber(language).format(bytes));

export const formatFileCount = (language: Language, count: number) =>
  plural(language, count, textsFor(language).files.fileCount)(wholeNumber(language).format(count));
