import type { FileKind } from './file-kind';
import { isEntityId } from './entity-id';
import type { CategoryAccess } from './file-permissions';

export type VisibleCategory = {
  id: string;
  name: string;
  access: Exclude<CategoryAccess, 'none'>;
  fileCount: number;
  totalBytes: number;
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
  // Chooses the icon in front of the name.
  kind: FileKind;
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

// A table loads this many files at a time; "show more" loads as many again. Thousands of rows with their menus make
// the page heavy, and nobody reads them all.
export const filesPerView = 100;
// The most one request returns, so that a reload can ask for everything shown so far.
export const maxFilesPerRequest = 500;

// A second click on the sorted column turns it around; another column starts ascending, the time newest first.
export const toggledFileSort = (current: FileSort, key: FileSortKey): FileSort => current.key === key
  ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  : { key, direction: key === 'uploadedAt' ? 'desc' : 'asc' };

// What the list of files is asked for: the files of one category, or with a `search` those of all visible categories
// whose name contains it. `after` is the opaque mark the previous page ended with.
export type FileListQuery = {
  categoryId: string | null;
  search: string;
  sort: FileSort;
  limit: number;
  after: string | null;
};

const sortKeys: readonly FileSortKey[] = ['name', 'size', 'uploader', 'uploadedAt'];
const longestSearch = 200;

// The query as the address of the list carries it; null for anything the list does not offer.
export function parseFileListQuery(params: URLSearchParams): FileListQuery | null {
  const category = params.get('category');
  const search = (params.get('q') ?? '').trim();
  const key = params.get('sort') ?? defaultFileSort.key;
  const direction = params.get('dir') ?? defaultFileSort.direction;
  const limit = Number(params.get('limit') ?? filesPerView);
  const after = params.get('after');
  if (category !== null && !isEntityId(category)) return null;
  if (category === null && search === '') return null;
  if (search.length > longestSearch) return null;
  if (!(sortKeys as readonly string[]).includes(key) || (direction !== 'asc' && direction !== 'desc')) return null;
  if (!Number.isInteger(limit) || limit < 1 || limit > maxFilesPerRequest) return null;
  if (after !== null && after.length > 400) return null;
  return { categoryId: category, search, sort: { key: key as FileSortKey, direction }, limit, after };
}

// ILIKE pattern for "contains": the characters that mean something to LIKE lose their meaning.
export const containsPattern = (search: string) => `%${search.replace(/[\\%_]/g, '\\$&')}%`;

// The list as the browser gets it: `next` is the mark to ask the following page with, null at the end. `total` is
// the number of all files of the query, given with the first page.
export type FileListPage = { files: CatalogFile[]; next: string | null; total: number | null };
