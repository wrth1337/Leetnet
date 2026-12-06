// A size for people: decimal units, a comma and one decimal place below 100 ("1,2 KB", "19,8 GB", "512 MB").

const units = ['KB', 'MB', 'GB', 'TB', 'PB'];

export function formatFileSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  let value = bytes / 1000;
  let unit = 0;
  // 999 950 bytes would round to "1000 KB".
  while (Math.round(value) >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const text = Math.round(value * 10) < 1000 ? value.toFixed(1).replace('.', ',') : String(Math.round(value));
  return `${text} ${units[unit]}`;
}

// The exact size, for tooltips: "19.812.345.678 Bytes".
export const formatExactBytes = (bytes: number) =>
  `${String(bytes).replace(/\B(?=(\d{3})+$)/g, '.')} ${bytes === 1 ? 'Byte' : 'Bytes'}`;

export const formatFileCount = (count: number) => count === 1 ? '1 Datei' : `${count} Dateien`;
