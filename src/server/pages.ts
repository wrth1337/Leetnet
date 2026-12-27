import type { PageImageInfo } from '@/domain/page-images';
import 'server-only';
import type { PoolClient } from 'pg';
import { normalizeContentInput } from '@/domain/content-input';
import { arrangePages, checkParent, menuEntries, type MenuEntry, type PageNode, type ParentCheck } from '@/domain/page-hierarchy';
import { canCreatePage, canEditPage, canManageAllPages, type PageEditorState } from '@/domain/pages';
import { parseVersion } from '@/domain/edit-version';
import { isEntityId } from '@/domain/entity-id';
import { pageReadersInput, type PageReadersProblem, type PageViewer } from '@/domain/page-permissions';
import { type ContentDetail, type ContentForEditor } from './content';
import { isFeatureEnabled } from './features';
import { attachPageImages, pageImagesSql, removeImageContents } from './page-images';
import { recordAdminEvent } from './admin-events';
import { getDatabasePool, inTransaction } from './database';
import { labelGroupTags, listGroupTags, lockChosenGroups, type GroupTagData, type StoredGroupTag } from './groups';
import type { Language } from '@/domain/i18n/languages';
import { pageReadersSql, readablePageSql } from './page-read-access';

type Actor = Parameters<typeof canEditPage>[0] & PageViewer;

export type ParentProblem = Exclude<ParentCheck, 'ok'> | 'conflict';
// `outdated` carries the stored page for someone who saved an older version of it.
export type PageSaveResult = 'forbidden' | 'invalid' | 'not-found' | 'version-missing' | ParentProblem | PageReadersProblem
  | { id: string; version: number } | { outdated: PageForEditor };

// The "readable by" choice as the form sends it; see `pageReadersInput`.
export type PageReadersForm = { mode: unknown; groupIds: readonly unknown[] };

// parentId comes from the form: undefined leaves the assignment unchanged, '' removes it, otherwise it names the parent.
// Only admins may send it, because a subpage of a menu entry appears in the menu right away.
async function resolveParent(account: Actor, pageId: string | null, parentId: unknown):
Promise<{ change: boolean; parentId: string | null } | 'forbidden' | 'invalid' | ParentProblem> {
  if (parentId === undefined || parentId === null) return { change: false, parentId: null };
  if (!canManageAllPages(account)) return 'forbidden';
  if (typeof parentId !== 'string') return 'invalid';
  if (parentId === '') return { change: true, parentId: null };
  if (!isEntityId(parentId)) return 'missing';
  const { rows: [state] } = await getDatabasePool().query<{ id: string | null; parentId: string | null; current: string | null; hasSubpages: boolean }>(
    `SELECT parent.id::text AS id, parent.parent_id::text AS "parentId",
            (SELECT parent_id::text FROM pages WHERE id = $2) AS current,
            EXISTS (SELECT 1 FROM pages WHERE parent_id = $2) AS "hasSubpages"
     FROM (SELECT 1) AS one LEFT JOIN pages parent ON parent.id = $1`, [parentId, pageId],
  );
  // Saving a page again with the parent it already has is not a new assignment.
  if (state!.current === parentId) return { change: false, parentId: null };
  const parent = state!.id === null ? null : { id: state!.id, parentId: state!.parentId };
  const check = checkParent({ pageId, parent, hasSubpages: state!.hasSubpages });
  return check === 'ok' ? { change: true, parentId } : check;
}

// The database enforces the one-level rule; a violation here means the hierarchy changed after the check above.
// Two pages assigned to each other at the same time can also end in a deadlock (40P01), with the same meaning.
function isHierarchyViolation(error: unknown) {
  const { code, constraint } = error as { code?: string; constraint?: string };
  return code === '40P01'
    || (code === '23503' && constraint === 'pages_parent_fkey')
    || (code === '23514' && constraint === 'pages_not_own_parent');
}

function isUnknownReaderGroup(error: unknown) {
  const { code, constraint } = error as { code?: string; constraint?: string };
  return code === '23503' && constraint === 'page_readers_group_id_fkey';
}

async function writeReaders(client: PoolClient, pageId: string, groupIds: readonly string[]) {
  await client.query('DELETE FROM page_readers WHERE page_id = $1', [pageId]);
  await client.query('INSERT INTO page_readers (page_id, group_id) SELECT $1, unnest($2::bigint[])', [pageId, groupIds]);
}

function saveProblem(error: unknown): 'conflict' | 'unknown-group' {
  if (isHierarchyViolation(error)) return 'conflict';
  if (isUnknownReaderGroup(error)) return 'unknown-group';
  throw error;
}

export async function createPage(account: Actor, title: unknown, body: unknown, parentId?: unknown, readers?: PageReadersForm):
Promise<Exclude<PageSaveResult, { outdated: PageForEditor }>> {
  if (!canCreatePage(account)) return 'forbidden';
  const input = normalizeContentInput(title, body);
  if (!input) return 'invalid';
  const readerIds = pageReadersInput(readers?.mode, readers?.groupIds ?? []);
  if (typeof readerIds === 'string') return readerIds;
  const parent = await resolveParent(account, null, parentId);
  if (typeof parent === 'string') return parent;
  try {
    // Page and restriction are stored together, so a restricted page is never open in between.
    return await inTransaction(async (client) => {
      const { rows: [page] } = await client.query<{ id: string }>(
        'INSERT INTO pages (author_id, title, body, parent_id) VALUES ($1, $2, $3, $4) RETURNING id::text AS id',
        [account.id, input.title, input.body, parent.parentId],
      );
      if (readerIds) await writeReaders(client, page!.id, readerIds);
      await attachPageImages(client, page!.id, String(account.id), input.body);
      return { id: page!.id, version: 1 };
    });
  } catch (error) {
    return saveProblem(error);
  }
}

export async function updatePage(
  account: Actor, pageId: string, loadedVersion: unknown, title: unknown, body: unknown, parentId?: unknown,
  readers?: PageReadersForm,
): Promise<PageSaveResult> {
  const page = await readPageForEditor(account, pageId);
  if (!page) return 'not-found';
  if (!canEditPage(account, page)) return 'forbidden';
  const input = normalizeContentInput(title, body);
  if (!input) return 'invalid';
  const readerIds = pageReadersInput(readers?.mode, readers?.groupIds ?? []);
  if (typeof readerIds === 'string') return readerIds;
  // Without the version there is nothing to compare with, and saving would overwrite blindly.
  const version = parseVersion(loadedVersion);
  if (version === null) return 'version-missing';
  // Answered before the parent is checked, which would judge choices made on the outdated page. The UPDATE below
  // decides for saves at the same moment.
  if (page.version !== version) return { outdated: page };
  const parent = await resolveParent(account, pageId, parentId);
  if (typeof parent === 'string') return parent;
  try {
    const saved = await inTransaction(async (client) => {
      if (readerIds) await lockChosenGroups(client, readerIds);
      // Authorship (or admin status) is checked in SQL as well, so a concurrent change cannot slip past the decision above.
      // A new parent appends the page to its siblings and drops its own menu entry.
      const result = await client.query(
        `UPDATE pages SET title = $1, body = $2, updated_at = CURRENT_TIMESTAMP, version = version + 1, updated_by = $4,
           parent_id = CASE WHEN $6::boolean THEN $7::bigint ELSE parent_id END,
           position = CASE WHEN $6::boolean AND $7::bigint IS DISTINCT FROM parent_id AND $7::bigint IS NOT NULL
                      THEN nextval('page_positions') ELSE position END,
           navigation_added_at = CASE WHEN $6::boolean AND $7::bigint IS NOT NULL THEN NULL ELSE navigation_added_at END
         WHERE id = $3 AND version = $8 AND ($5::boolean OR author_id = $4)`,
        [input.title, input.body, pageId, account.id, canManageAllPages(account), parent.change, parent.parentId, version],
      );
      // Nothing else is written then: the version or the right changed since the page was read.
      if (result.rowCount !== 1) return null;
      if (readerIds) await writeReaders(client, pageId, readerIds);
      await attachPageImages(client, pageId, String(account.id), input.body);
      return { id: pageId, version: version + 1 };
    });
    if (saved) return saved;
  } catch (error) {
    return saveProblem(error);
  }
  // Read again with the rights of now: the stored page goes only to someone who may still read and edit it.
  const stored = await readPageForEditor(account, pageId);
  if (!stored) return 'not-found';
  return canEditPage(account, stored) ? { outdated: stored } : 'forbidden';
}

export type PageForEditor = ContentForEditor & {
  authorId: string; parentId: string | null; hasSubpages: boolean; inNavigation: boolean; readerGroupIds: string[];
  images: PageImageInfo[]; version: number; updatedAt: Date; changedBy: string | null;
};

// Null for a page the viewer may not read, as for one that does not exist.
export async function readPageForEditor(viewer: PageViewer, pageId: string): Promise<PageForEditor | null> {
  if (!isEntityId(pageId)) return null;
  const params: unknown[] = [pageId];
  const { rows: [page] } = await getDatabasePool().query<PageForEditor>(
    `SELECT p.id::text AS id, p.author_id::text AS "authorId", p.title, p.body, p.parent_id::text AS "parentId",
            EXISTS (SELECT 1 FROM pages c WHERE c.parent_id = p.id) AS "hasSubpages",
            p.navigation_added_at IS NOT NULL AS "inNavigation",
            ARRAY(SELECT group_id::text FROM page_readers WHERE page_id = p.id) AS "readerGroupIds",
            ${pageImagesSql('p.id')} AS images, p.version, p.updated_at AS "updatedAt", u.nickname AS "changedBy"
     FROM pages p LEFT JOIN accounts u ON u.id = p.updated_by WHERE p.id = $1 AND ${readablePageSql(viewer, 'p', params)}`, params,
  );
  return page ?? null;
}

// The page as the editor holds it, with the choices it offers.
export async function pageEditorState(language: Language, viewer: PageViewer & Actor, page: PageForEditor):
Promise<PageEditorState> {
  return {
    title: page.title, body: page.body, images: page.images,
    readers: { groups: await listGroupTags(language), selected: page.readerGroupIds },
    hierarchy: canManageAllPages(viewer) ? {
      options: await listParentOptions(page.id), parentId: page.parentId, hasSubpages: page.hasSubpages,
      inNavigation: page.inNavigation,
    } : null,
  };
}

// The pages another page can be assigned to: top-level pages other than itself. Only for admins, who read every page.
export async function listParentOptions(pageId?: string): Promise<{ id: string; title: string }[]> {
  const { rows } = await getDatabasePool().query<{ id: string; title: string }>(
    'SELECT id::text AS id, title FROM pages WHERE parent_id IS NULL AND id IS DISTINCT FROM $1 ORDER BY lower(title), id',
    [pageId ?? null],
  );
  return rows;
}

export type PageDetail = ContentDetail & {
  authorId: string; updatedAt: Date; parent: { id: string; title: string } | null; readers: GroupTagData[];
  images: PageImageInfo[];
};

export type PageListRow = { id: string; title: string; authorName: string; updatedAt: Date; own: boolean };

// Every page the viewer may read, whether or not the menu or the home page shows it.
export async function listAllPages(viewer: PageViewer): Promise<PageListRow[]> {
  const params: unknown[] = [viewer.id];
  const { rows } = await getDatabasePool().query<PageListRow>(
    `SELECT p.id::text AS id, p.title, a.nickname AS "authorName", p.updated_at AS "updatedAt", p.author_id = $1 AS own
     FROM pages p JOIN accounts a ON a.id = p.author_id WHERE ${readablePageSql(viewer, 'p', params)}
     ORDER BY lower(p.title), p.id`, params,
  );
  return rows;
}

// Null for a page the viewer may not read. A parent page they may not read (possible for the author of the subpage)
// is left out.
export async function readPage(language: Language, viewer: PageViewer, pageId: string): Promise<PageDetail | null> {
  if (!isEntityId(pageId)) return null;
  const params: unknown[] = [pageId];
  const { rows: [page] } = await getDatabasePool().query<Omit<PageDetail, 'readers'> & { readers: StoredGroupTag[] }>(
    `SELECT p.id::text AS id, p.title, p.body, p.author_id::text AS "authorId",
            a.nickname AS "authorName", p.created_at AS "createdAt", p.updated_at AS "updatedAt",
            CASE WHEN parent.id IS NOT NULL THEN json_build_object('id', parent.id::text, 'title', parent.title) END AS parent,
            ${pageReadersSql('p.id')} AS readers, ${pageImagesSql('p.id')} AS images
     FROM pages p JOIN accounts a ON a.id = p.author_id
     LEFT JOIN pages parent ON parent.id = p.parent_id AND ${readablePageSql(viewer, 'parent', params)}
     WHERE p.id = $1 AND ${readablePageSql(viewer, 'p', params)}`, params,
  );
  return page ? { ...page, readers: labelGroupTags(language, page.readers) } : null;
}

const hierarchyColumns = `p.id::text AS id, p.title, p.parent_id::text AS "parentId", p.position::float8 AS position,
  p.navigation_added_at IS NOT NULL AS "inNavigation"`;

type HierarchyRow = { id: string; title: string; parentId: string | null; position: number; inNavigation: boolean };

// For a view whose content the entries are, which has to tell a failure from an empty menu.
export async function loadNavigationPages(viewer: PageViewer): Promise<MenuEntry[]> {
  if (!await isFeatureEnabled('pages')) return [];
  const params: unknown[] = [];
  const { rows } = await getDatabasePool().query<HierarchyRow>(
    `SELECT ${hierarchyColumns} FROM pages p
     WHERE (p.navigation_added_at IS NOT NULL
        OR p.parent_id IN (SELECT id FROM pages WHERE navigation_added_at IS NOT NULL))
       AND ${readablePageSql(viewer, 'p', params)}`, params,
  );
  return menuEntries(rows);
}

// For the sidebar, which stays usable without them.
export async function listNavigationPages(viewer: PageViewer): Promise<MenuEntry[]> {
  try {
    return await loadNavigationPages(viewer);
  } catch (error) {
    console.error('Could not load the navigation entries:', error);
    return [];
  }
}

export type AdminPageRow = HierarchyRow & { authorName: string; updatedAt: Date; readers: GroupTagData[] };

// Only for admins, who read every page.
export async function listPagesForAdmin(language: Language): Promise<PageNode<AdminPageRow>[]> {
  const { rows } = await getDatabasePool().query<Omit<AdminPageRow, 'readers'> & { readers: StoredGroupTag[] }>(
    `SELECT ${hierarchyColumns}, a.nickname AS "authorName", p.updated_at AS "updatedAt", ${pageReadersSql('p.id')} AS readers
     FROM pages p JOIN accounts a ON a.id = p.author_id ORDER BY p.created_at DESC, p.id DESC`,
  );
  return arrangePages(rows.map((row) => ({ ...row, readers: labelGroupTags(language, row.readers) })));
}

// For the rights overview of the admin area: the pages that are restricted, with the groups that may read them.
export async function listRestrictedPages(language: Language): Promise<{ id: string; title: string; readers: GroupTagData[] }[]> {
  const { rows } = await getDatabasePool().query<{ id: string; title: string; readers: StoredGroupTag[] }>(
    `SELECT p.id::text AS id, p.title, ${pageReadersSql('p.id')} AS readers FROM pages p
     WHERE EXISTS (SELECT 1 FROM page_readers WHERE page_id = p.id) ORDER BY lower(p.title), p.id`,
  );
  return rows.map((row) => ({ ...row, readers: labelGroupTags(language, row.readers) }));
}

// The menu entry is a column of the page, so it disappears with it, as do its images. Subpages become pages of their own
// (foreign key).
export async function deletePage(account: Actor, pageId: string): Promise<'forbidden' | 'not-found' | 'deleted'> {
  if (!canManageAllPages(account)) return 'forbidden';
  if (!isEntityId(pageId)) return 'not-found';
  const images = await inTransaction(async (client) => {
    // The lock waits for an image upload into this page, so its content is known here.
    const { rows: [page] } = await client.query<{ title: string }>('SELECT title FROM pages WHERE id = $1 FOR UPDATE', [pageId]);
    if (!page) return null;
    const { rows } = await client.query<{ storageKey: string }>(
      'SELECT storage_key AS "storageKey" FROM page_images WHERE page_id = $1', [pageId],
    );
    await client.query('DELETE FROM pages WHERE id = $1', [pageId]);
    await recordAdminEvent(client, account, { action: 'page.deleted', target: { id: pageId, name: page.title } });
    return rows.map((image) => image.storageKey);
  });
  if (!images) return 'not-found';
  await removeImageContents(images);
  return 'deleted';
}

export async function setPageNavigation(account: Actor, pageId: string, inNavigation: boolean):
Promise<'forbidden' | 'not-found' | 'subpage' | 'saved'> {
  if (!canManageAllPages(account)) return 'forbidden';
  if (!isEntityId(pageId)) return 'not-found';
  // A repeated "add" keeps timestamp and position; a new entry goes to the end of the menu.
  const result = await getDatabasePool().query(
    `UPDATE pages SET
       navigation_added_at = CASE WHEN $2::boolean THEN COALESCE(navigation_added_at, CURRENT_TIMESTAMP) END,
       position = CASE WHEN $2::boolean AND navigation_added_at IS NULL THEN nextval('page_positions') ELSE position END
     WHERE id = $1 AND (NOT $2::boolean OR parent_id IS NULL)`,
    [pageId, inNavigation],
  );
  if (result.rowCount === 1) return 'saved';
  const { rowCount } = await getDatabasePool().query('SELECT 1 FROM pages WHERE id = $1', [pageId]);
  return rowCount === 1 ? 'subpage' : 'not-found';
}

// Swaps a menu entry or subpage with its neighbour. At either end nothing changes.
export async function movePage(account: Actor, pageId: string, direction: 'up' | 'down'):
Promise<'forbidden' | 'not-found' | 'not-sortable' | 'saved'> {
  if (!canManageAllPages(account)) return 'forbidden';
  if (!isEntityId(pageId)) return 'not-found';
  return inTransaction(async (client) => {
    // One move at a time, so two swaps never work from the same order.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('leetnet.page-order'))");
    const { rows: [page] } = await client.query<{ parentId: string | null; position: string; inNavigation: boolean }>(
      `SELECT parent_id::text AS "parentId", position::text AS position, navigation_added_at IS NOT NULL AS "inNavigation"
       FROM pages WHERE id = $1 FOR UPDATE`, [pageId],
    );
    if (!page) return 'not-found';
    if (page.parentId === null && !page.inNavigation) return 'not-sortable';
    const up = direction === 'up';
    const { rows: [neighbour] } = await client.query<{ id: string; position: string }>(
      `SELECT id::text AS id, position::text AS position FROM pages
       WHERE parent_id IS NOT DISTINCT FROM $1::bigint AND ($1::bigint IS NOT NULL OR navigation_added_at IS NOT NULL)
         AND (position, id) ${up ? '<' : '>'} ($2::bigint, $3::bigint)
       ORDER BY position ${up ? 'DESC' : 'ASC'}, id ${up ? 'DESC' : 'ASC'} LIMIT 1 FOR UPDATE`,
      [page.parentId, page.position, pageId],
    );
    if (neighbour) {
      await client.query(
        'UPDATE pages SET position = CASE WHEN id = $1 THEN $4::bigint ELSE $3::bigint END WHERE id IN ($1, $2)',
        [pageId, neighbour.id, page.position, neighbour.position],
      );
    }
    return 'saved';
  });
}
