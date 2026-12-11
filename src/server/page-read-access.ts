import 'server-only';
import { pageReadFilter, type PageViewer } from '@/domain/page-permissions';
import { defaultNameSql } from './groups';

// The one place that decides in SQL whether a viewer reads the page in the table `page`; every query that hands page
// titles or texts to someone filters with it. Appends the parameters it needs to `params`.
export function readablePageSql(viewer: PageViewer, page: string, params: unknown[]): string {
  const filter = pageReadFilter(viewer);
  if (filter.all) return 'TRUE';
  const account = `$${params.push(filter.accountId)}::bigint`;
  const groups = `$${params.push(filter.groupIds)}::bigint[]`;
  // Open to this viewer: not restricted at all, or restricted to one of their groups.
  const open = (pageId: string) => `(NOT EXISTS (SELECT 1 FROM page_readers r WHERE r.page_id = ${pageId})
    OR EXISTS (SELECT 1 FROM page_readers r WHERE r.page_id = ${pageId} AND r.group_id = ANY(${groups})))`;
  // There is only one level of subpages, so looking at the parent is enough.
  return `(${page}.author_id = ${account} OR (${open(`${page}.id`)} AND (${page}.parent_id IS NULL OR EXISTS (
    SELECT 1 FROM pages up WHERE up.id = ${page}.parent_id AND (up.author_id = ${account} OR ${open('up.id')})))))`;
}

// The groups a page is restricted to, for showing them; empty for a page everyone reads.
export const pageReadersSql = (pageId: string) => `COALESCE((
  SELECT json_agg(json_build_object('id', g.id::text, 'name', g.name, 'color', g.color, 'defaultName', ${defaultNameSql('g.id', 'g.default_name')}) ORDER BY lower(g.name), g.id)
  FROM page_readers pr JOIN groups g ON g.id = pr.group_id WHERE pr.page_id = ${pageId}), '[]')`;
