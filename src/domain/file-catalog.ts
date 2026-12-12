import type { CategoryAccess } from './file-permissions';

export type VisibleCategory = {
  id: string;
  name: string;
  access: Exclude<CategoryAccess, 'none'>;
};

// A catalog entry as the browser gets it: nothing about where or how the content is stored.
export type CatalogFile = {
  id: string;
  categoryId: string;
  name: string;
  sizeBytes: number;
  uploaderId: string;
  // The uploader's nickname.
  uploader: string;
  // ISO 8601.
  uploadedAt: string;
  // The same moment spelled out, formatted by the server.
  uploadedAtExact: string;
  // The account may rename and delete it.
  mayChange: boolean;
  // A small image that is shown in front of the name.
  preview: boolean;
};

const previewTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

// The preview loads the whole file, hence the size limit. Other formats, SVG among them, show the file icon.
export const hasPreview = (mimeType: string, sizeBytes: number, maximumBytes: number) =>
  previewTypes.has(mimeType) && sizeBytes > 0 && sizeBytes <= maximumBytes;

export type FileSortKey = 'name' | 'size' | 'uploader' | 'uploadedAt';
export type FileSort = { key: FileSortKey; direction: 'asc' | 'desc' };

export const defaultFileSort: FileSort = { key: 'uploadedAt', direction: 'desc' };

// A table shows this many files first; "show more" adds as many again. Thousands of rows with their menus make the
// page heavy, and nobody reads them all.
export const filesPerView = 100;

// A second click on the sorted column turns it around; another column starts ascending, the time newest first.
export const toggledFileSort = (current: FileSort, key: FileSortKey): FileSort => current.key === key
  ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  : { key, direction: key === 'uploadedAt' ? 'desc' : 'asc' };

const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

const compareBy: Record<FileSortKey, (a: CatalogFile, b: CatalogFile) => number> = {
  name: (a, b) => collator.compare(a.name, b.name),
  size: (a, b) => a.sizeBytes - b.sizeBytes,
  uploader: (a, b) => collator.compare(a.uploader, b.uploader),
  // ISO 8601 in UTC sorts as text.
  uploadedAt: (a, b) => a.uploadedAt.localeCompare(b.uploadedAt),
};

// A sorted copy; ties are decided by the name.
export function sortFiles(files: readonly CatalogFile[], { key, direction }: FileSort): CatalogFile[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...files].sort((a, b) => sign * compareBy[key](a, b) || compareBy.name(a, b));
}

// A case-insensitive substring of the name. Without a query there is no search, so nothing is filtered.
export function searchFiles(files: readonly CatalogFile[], query: string): CatalogFile[] {
  const needle = query.trim().toLocaleLowerCase('de');
  return files.filter((file) => file.name.toLocaleLowerCase('de').includes(needle));
}

// The counts shown for a category come from the same files as its table.
export function summarizeCategory(files: readonly CatalogFile[], categoryId: string) {
  let fileCount = 0;
  let totalBytes = 0;
  for (const file of files) {
    if (file.categoryId !== categoryId) continue;
    fileCount += 1;
    totalBytes += file.sizeBytes;
  }
  return { fileCount, totalBytes };
}
