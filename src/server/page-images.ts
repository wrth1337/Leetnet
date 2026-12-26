// Images of pages: their rows follow the rights of the page, their contents lie in the file storage.
import 'server-only';
import { randomUUID } from 'node:crypto';
import { open, rename, rm, writeFile, type FileHandle } from 'node:fs/promises';
import type { PoolClient } from 'pg';
import { isEntityId } from '@/domain/entity-id';
import { isFileName } from '@/domain/file-names';
import { inspectImage, type ImageType } from '@/domain/image-file';
import { maximumPageImageBytes, referencedImageIds, unusedPageImageHours, type PageImageInfo } from '@/domain/page-images';
import { canCreatePage, canEditPage, canManageAllPages } from '@/domain/pages';
import type { PageViewer } from '@/domain/page-permissions';
import { getDatabasePool, inTransaction } from './database';
import { contentPath, freeBytes, partialPath, reservedBytes } from './files/storage';
import { readablePageSql } from './page-read-access';

type Actor = Parameters<typeof canEditPage>[0] & PageViewer;

export type PageImageRejection = 'forbidden' | 'not-found' | 'invalid' | 'too-large' | 'unsupported' | 'storage-full';
export type SavedPageImage = PageImageInfo;

// The images of a page as one JSON column. The caller has checked that the viewer reads the page.
export const pageImagesSql = (pageId: string) => `COALESCE((SELECT json_agg(json_build_object(
  'id', i.id::text, 'width', i.width, 'height', i.height)) FROM page_images i WHERE i.page_id = ${pageId}), '[]')`;

// `pageId` null: an image for a page that is still being written. A page the account may not read is as missing.
async function mayAddImage(actor: Actor, pageId: string | null): Promise<'allowed' | 'forbidden' | 'not-found'> {
  if (pageId === null) return canCreatePage(actor) ? 'allowed' : 'forbidden';
  if (!isEntityId(pageId)) return 'not-found';
  const params: unknown[] = [pageId];
  const { rows: [page] } = await getDatabasePool().query<{ authorId: string }>(
    `SELECT p.author_id::text AS "authorId" FROM pages p WHERE p.id = $1 AND ${readablePageSql(actor, 'p', params)}`, params,
  );
  if (!page) return 'not-found';
  return canEditPage(actor, page) ? 'allowed' : 'forbidden';
}

// `readInput` reads the request body; it only runs for an account that may add an image here.
export async function savePageImage(
  actor: Actor, pageId: string | null, readInput: () => Promise<unknown>,
): Promise<SavedPageImage | PageImageRejection> {
  const permission = await mayAddImage(actor, pageId);
  if (permission !== 'allowed') return permission;

  const input = await readInput();
  if (!(input instanceof File) || !isFileName(input.name)) return 'invalid';
  if (input.size > maximumPageImageBytes) return 'too-large';
  const image = inspectImage(new Uint8Array(await input.arrayBuffer()));
  if (!image) return 'unsupported';
  // Room that running file uploads have claimed is not counted: the reserve takes a few images.
  if (await freeBytes() - reservedBytes() < image.bytes.length) return 'storage-full';

  const storageKey = randomUUID();
  let moved = false;
  try {
    await writeFile(partialPath(storageKey), image.bytes, { flag: 'wx', flush: true });
    return await inTransaction(async (client): Promise<SavedPageImage | PageImageRejection> => {
      if (pageId !== null) {
        // The page may be gone or have another author by now; the lock holds it until the image is stored.
        const { rows: [page] } = await client.query<{ editable: boolean }>(
          'SELECT ($2::boolean OR author_id = $3) AS editable FROM pages WHERE id = $1 FOR KEY SHARE',
          [pageId, canManageAllPages(actor), actor.id],
        );
        if (!page) return 'not-found';
        if (!page.editable) return 'forbidden';
      }
      const { rows: [row] } = await client.query<{ id: string }>(
        `INSERT INTO page_images (page_id, uploader_id, name, storage_key, mime_type, size_bytes, width, height)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id::text AS id`,
        [pageId, actor.id, input.name, storageKey, image.type, image.bytes.length, image.width, image.height],
      );
      await rename(partialPath(storageKey), contentPath(storageKey));
      moved = true;
      return { id: row!.id, width: image.width, height: image.height };
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOSPC') return 'storage-full';
    if (moved) await removeUnreferencedContent(storageKey);
    throw error;
  } finally {
    await rm(partialPath(storageKey), { force: true });
  }
}

// After a failed commit that may have happened after all: the content only goes if no row certainly uses it.
async function removeUnreferencedContent(storageKey: string) {
  try {
    const { rowCount } = await getDatabasePool().query('SELECT 1 FROM page_images WHERE storage_key = $1', [storageKey]);
    if (rowCount === 0) await removeImageContents([storageKey]);
  } catch (error) {
    console.error('Could not remove the content of a failed image upload:', error);
  }
}

// For images whose rows are gone. A content left behind only occupies space.
export async function removeImageContents(storageKeys: readonly string[]) {
  await Promise.all(storageKeys.map((storageKey) => rm(contentPath(storageKey), { force: true })
    .catch((error: unknown) => console.error('Could not remove the content of a page image:', error))));
}

// Gives the page the images its text names that this account uploaded for a page that did not exist yet. Ids of
// other images change nothing.
export async function attachPageImages(client: PoolClient, pageId: string, accountId: string, body: string) {
  const ids = referencedImageIds(body);
  if (ids.length === 0) return;
  await client.query(
    'UPDATE page_images SET page_id = $1 WHERE id = ANY($2::bigint[]) AND uploader_id = $3 AND page_id IS NULL',
    [pageId, ids, accountId],
  );
}

// Removes what has been unused for a day: images that never got a page, and images their page's text no longer names,
// counted from its last save. Runs at startup and then periodically.
export async function sweepPageImages(): Promise<void> {
  const { rows: orphans } = await getDatabasePool().query<{ storageKey: string }>(
    `DELETE FROM page_images WHERE page_id IS NULL AND uploaded_at < CURRENT_TIMESTAMP - make_interval(hours => $1)
     RETURNING storage_key AS "storageKey"`, [unusedPageImageHours],
  );
  await removeImageContents(orphans.map(({ storageKey }) => storageKey));

  const { rows: pages } = await getDatabasePool().query<{ id: string; body: string; imageIds: string[] }>(
    `SELECT p.id::text AS id, p.body, array_agg(i.id::text) AS "imageIds" FROM pages p JOIN page_images i ON i.page_id = p.id
     WHERE p.updated_at < CURRENT_TIMESTAMP - make_interval(hours => $1)
       AND i.uploaded_at < CURRENT_TIMESTAMP - make_interval(hours => $1)
     GROUP BY p.id`, [unusedPageImageHours],
  );
  for (const page of pages) {
    const named = new Set(referencedImageIds(page.body));
    if (page.imageIds.some((id) => !named.has(id))) await removeUnnamedImages(page.id);
  }
}

async function removeUnnamedImages(pageId: string) {
  const removed = await inTransaction(async (client) => {
    // The lock keeps a save from naming an image again while it is removed. A page saved just now is left alone.
    const { rows: [page] } = await client.query<{ body: string }>(
      'SELECT body FROM pages WHERE id = $1 AND updated_at < CURRENT_TIMESTAMP - make_interval(hours => $2) FOR SHARE',
      [pageId, unusedPageImageHours],
    );
    if (!page) return [];
    const { rows } = await client.query<{ storageKey: string }>(
      `DELETE FROM page_images WHERE page_id = $1 AND uploaded_at < CURRENT_TIMESTAMP - make_interval(hours => $2)
         AND id <> ALL($3::bigint[]) RETURNING storage_key AS "storageKey"`,
      [pageId, unusedPageImageHours, referencedImageIds(page.body)],
    );
    return rows.map(({ storageKey }) => storageKey);
  });
  await removeImageContents(removed);
}

export type StoredPageImage = { name: string; storageKey: string; type: ImageType; size: number };

// Null: no such image, or the viewer may not read its page. Without a page only the uploader reads it.
export async function findPageImage(viewer: PageViewer, id: string): Promise<StoredPageImage | null> {
  if (!isEntityId(id)) return null;
  const params: unknown[] = [id, viewer.id];
  const { rows: [image] } = await getDatabasePool().query<StoredPageImage>(
    `SELECT i.name, i.storage_key AS "storageKey", i.mime_type AS type, i.size_bytes AS size
     FROM page_images i LEFT JOIN pages p ON p.id = i.page_id
     WHERE i.id = $1 AND CASE WHEN i.page_id IS NULL THEN i.uploader_id = $2::bigint
       ELSE ${readablePageSql(viewer, 'p', params)} END`, params,
  );
  return image ?? null;
}

// Null if the content is missing or damaged. The caller closes the handle.
export async function openPageImage({ storageKey, size }: StoredPageImage): Promise<FileHandle | null> {
  let content: FileHandle | undefined;
  try {
    content = await open(contentPath(storageKey));
    if ((await content.stat()).size !== size) throw new Error('The content has the wrong size.');
    return content;
  } catch (error) {
    await content?.close();
    console.error(`Could not read the page image content ${storageKey}:`, error);
    return null;
  }
}
