// What one account sees of the catalog, with only the fields the browser needs: no grants of other groups,
// no storage keys. The categories come with the page; the files are listed page by page.
import { fileKind } from '@/domain/file-kind';
import 'server-only';
import { cache } from 'react';
import {
  containsPattern, hasPreview, type CatalogFile, type FileListPage, type FileListQuery, type FileSort, type FileSortKey, type VisibleCategory,
} from '@/domain/file-catalog';
import { isEntityId } from '@/domain/entity-id';
import { canChangeFile, categoryAccess } from '@/domain/file-permissions';
import { formatExactTime } from '@/domain/time-format';
import { getDatabasePool, utcTimestamp } from '../database';
import { decodePageMark, encodePageMark } from '../page-marks';
import { fileActor, type CategoryGrants } from './access';
import { listCategories } from './categories';
import { previewMaxBytes } from './storage';
import type { Language } from '@/domain/i18n/languages';

type Account = Parameters<typeof fileActor>[0];

// The visible categories together with their grants, which stay on the server. Read once per page render.
const visibleWithGrants = cache(async (account: Account, counts: boolean) => {
  const actor = fileActor(account);
  return (await listCategories({ counts })).flatMap(({ id, name, grants, fileCount, totalBytes }) => {
    const access = categoryAccess(actor, grants);
    return access === 'none' ? [] : [{ category: { id, name, access, fileCount, totalBytes } satisfies VisibleCategory, grants }];
  });
});

export async function listVisibleCategories(account: Account): Promise<VisibleCategory[]> {
  return (await visibleWithGrants(account, true)).map(({ category }) => category);
}

type FileRow = Pick<CatalogFile, 'id' | 'categoryId' | 'name' | 'uploader' | 'uploaderId'>
  & { size: string; uploadedAt: Date; mimeType: string; mark: string };

// How each sort is compared in SQL and how its value travels in the mark of the next page. The names sort by the
// collation of the file list, like the browser did. Between equal values the name decides, then the id, both
// ascending whatever the direction.
const sorting: Record<FileSortKey, { expression: string; cast: string; mark: string }> = {
  uploadedAt: { expression: 'f.uploaded_at', cast: 'timestamptz', mark: utcTimestamp('f.uploaded_at') },
  name: { expression: 'f.name COLLATE file_name_order', cast: 'text', mark: 'f.name' },
  size: { expression: 'f.size_bytes', cast: 'bigint', mark: 'f.size_bytes::text' },
  uploader: { expression: 'a.nickname COLLATE file_name_order', cast: 'text', mark: 'a.nickname' },
};

// The mark names the sort, so that it fits only the query it came from.
const encodeMark = ({ key, direction }: FileSort, value: string, name: string, id: string) =>
  encodePageMark([key, direction, value, name, id]);

// null: not a mark that this module made for this sort.
function decodeMark({ key, direction }: FileSort, text: string): { value: string; name: string; id: string } | null {
  const parts = decodePageMark(text, 5);
  if (!parts) return null;
  const [markKey, markDirection, value, name, id] = parts;
  if (markKey !== key || markDirection !== direction) return null;
  if (!isEntityId(id) || value.length > 300 || name.length > 300) return null;
  if (key === 'size' && !/^\d{1,15}$/.test(value)) return null;
  if (key === 'uploadedAt' && !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(value)) return null;
  return { value, name, id };
}

// One page of files, or why there is none: 'unknown-category' for a category the account does not see (it looks like
// a missing one), 'invalid-mark' for a mark that does not belong to this query.
export async function listCatalogFiles(
  language: Language, account: Account, query: FileListQuery,
): Promise<FileListPage | 'unknown-category' | 'invalid-mark'> {
  const visible = await visibleWithGrants(account, false);
  const grantsOf = new Map<string, CategoryGrants>(visible.map(({ category, grants }) => [category.id, grants]));
  if (query.categoryId !== null && !grantsOf.has(query.categoryId)) return 'unknown-category';
  const { sort, limit } = query;
  const mark = query.after === null ? null : decodeMark(sort, query.after);
  if (query.after !== null && !mark) return 'invalid-mark';

  const params: unknown[] = [query.categoryId === null ? [...grantsOf.keys()] : [query.categoryId]];
  let where = 'f.category_id = ANY($1::bigint[])';
  // A search looks at the names of all visible categories; a category shows them all.
  if (query.search !== '') where += ` AND f.name ILIKE $${params.push(containsPattern(query.search))}`;
  const { expression, cast, mark: markColumn } = sorting[sort.key];
  const direction = sort.direction === 'asc' ? 'ASC' : 'DESC';
  const filters = where;
  const filterParams = [...params];
  // The directions differ, so the rows after the mark are not one row comparison.
  const tieBreak = sorting.name.expression;
  if (mark) {
    const value = `$${params.push(mark.value)}::${cast}`;
    where += ` AND (${expression} ${sort.direction === 'asc' ? '>' : '<'} ${value}
      OR (${expression} = ${value} AND (${tieBreak}, f.id) > ($${params.push(mark.name)}::text, $${params.push(mark.id)}::bigint)))`;
  }
  const pool = getDatabasePool();
  const [{ rows }, total] = await Promise.all([
    pool.query<FileRow>(
      `SELECT f.id::text AS id, f.category_id::text AS "categoryId", f.name, f.size_bytes AS size,
              a.nickname AS uploader, f.uploaded_at AS "uploadedAt", f.uploader_id::text AS "uploaderId",
              f.mime_type AS "mimeType", ${markColumn} AS mark
       FROM files f JOIN accounts a ON a.id = f.uploader_id
       WHERE ${where}
       ORDER BY ${expression} ${direction}, ${tieBreak}, f.id
       LIMIT ${limit + 1}`,
      params,
    ),
    // Only the first page says how many files there are.
    query.after === null
      ? pool.query<{ total: number }>(`SELECT count(*)::int AS total FROM files f WHERE ${filters}`, filterParams)
        .then(({ rows: [row] }) => row!.total)
      : Promise.resolve(null),
  ]);
  const shown = rows.slice(0, limit);
  const last = shown.at(-1);
  const actor = fileActor(account);
  const previewLimit = previewMaxBytes();
  return {
    files: shown.map(({ size, uploadedAt, mimeType, mark, ...file }) => ({
      // The mark of the row only serves the next page.
      ...(void mark, file),
      sizeBytes: Number(size),
      uploadedAt: uploadedAt.toISOString(),
      uploadedAtExact: formatExactTime(language, uploadedAt),
      mayChange: canChangeFile(actor, file, grantsOf.get(file.categoryId)!),
      kind: fileKind(file.name, mimeType),
      preview: hasPreview(mimeType, Number(size), previewLimit),
    })),
    next: rows.length > limit && last ? encodeMark(sort, last.mark, last.name, last.id) : null,
    total,
  };
}
