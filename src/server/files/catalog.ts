// What one account sees of the catalog, with only the fields the browser needs: no grants of other groups,
// no storage keys.
import 'server-only';
import { hasPreview, type CatalogFile, type VisibleCategory } from '@/domain/file-catalog';
import { canChangeFile, categoryAccess } from '@/domain/file-permissions';
import { formatExactTime } from '@/domain/time-format';
import { getDatabasePool } from '../database';
import { fileActor, type CategoryGrants } from './access';
import { listCategories } from './categories';
import { previewMaxBytes } from './storage';
import type { Language } from '@/domain/i18n/languages';

type Account = Parameters<typeof fileActor>[0];

// The visible categories together with their grants, which stay on the server.
async function visibleWithGrants(account: Account) {
  const actor = fileActor(account);
  return (await listCategories()).flatMap(({ id, name, grants }) => {
    const access = categoryAccess(actor, grants);
    return access === 'none' ? [] : [{ category: { id, name, access } satisfies VisibleCategory, grants }];
  });
}

export async function listVisibleCategories(account: Account): Promise<VisibleCategory[]> {
  return (await visibleWithGrants(account)).map(({ category }) => category);
}

type FileRow = Pick<CatalogFile, 'id' | 'categoryId' | 'name' | 'uploader' | 'uploaderId'>
  & { size: string; uploadedAt: Date; mimeType: string };

export async function loadCatalog(language: Language, account: Account): Promise<{ categories: VisibleCategory[]; files: CatalogFile[] }> {
  const visible = await visibleWithGrants(account);
  const grantsOf = new Map<string, CategoryGrants>(visible.map(({ category, grants }) => [category.id, grants]));
  const { rows } = await getDatabasePool().query<FileRow>(
    `SELECT f.id::text AS id, f.category_id::text AS "categoryId", f.name, f.size_bytes AS size,
            a.nickname AS uploader, f.uploaded_at AS "uploadedAt", f.uploader_id::text AS "uploaderId",
            f.mime_type AS "mimeType"
     FROM files f JOIN accounts a ON a.id = f.uploader_id
     WHERE f.category_id = ANY($1::bigint[])`,
    [[...grantsOf.keys()]],
  );
  const actor = fileActor(account);
  const previewLimit = previewMaxBytes();
  return {
    categories: visible.map(({ category }) => category),
    files: rows.map(({ size, uploadedAt, mimeType, ...file }) => ({
      ...file,
      sizeBytes: Number(size),
      uploadedAt: uploadedAt.toISOString(),
      uploadedAtExact: formatExactTime(language, uploadedAt),
      mayChange: canChangeFile(actor, file, grantsOf.get(file.categoryId)!),
      preview: hasPreview(mimeType, Number(size), previewLimit),
    })),
  };
}
