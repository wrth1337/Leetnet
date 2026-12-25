// How the projector view is set up, and the pages that can be shown on it.
import 'server-only';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { parseScreenSettings, type ScreenPart, type ScreenSettings, type ScreenSettingsInput } from '@/domain/screen';
import { getDatabasePool, inTransaction } from './database';
import { pageImagesSql } from './page-images';
import { readablePageSql } from './page-read-access';
import type { PageImageInfo } from '@/domain/page-images';

// The projector shows only what everyone may read, so its pages are those open to an account without groups.
const everyone = { id: '0', groups: [] };

type ScreenPage = { id: string; title: string; body: string; images: PageImageInfo[] };

// The settings and, in the same query, the chosen pages as long as everyone may read them, ordered by title.
export async function readScreenSetup(): Promise<ScreenSettings & { pages: ScreenPage[] }> {
  const params: unknown[] = [];
  const { rows: [row] } = await getDatabasePool().query<{ hidden: ScreenPart[]; seconds: number; pages: ScreenPage[] }>(
    `SELECT i.screen_hidden_parts AS hidden, i.screen_slide_seconds AS seconds, COALESCE((
       SELECT json_agg(json_build_object('id', p.id::text, 'title', p.title, 'body', p.body,
         'images', ${pageImagesSql('p.id')}) ORDER BY lower(p.title), p.id)
       FROM screen_pages s JOIN pages p ON p.id = s.page_id WHERE ${readablePageSql(everyone, 'p', params)}), '[]') AS pages
     FROM installation i WHERE i.singleton = true`, params,
  );
  if (!row) throw new Error('Installation has not been initialized.');
  return { ...row, pageIds: row.pages.map((page) => page.id) };
}

export async function listScreenPageOptions(): Promise<{ id: string; title: string }[]> {
  const params: unknown[] = [];
  const { rows } = await getDatabasePool().query<{ id: string; title: string }>(
    `SELECT p.id::text AS id, p.title FROM pages p WHERE ${readablePageSql(everyone, 'p', params)}
     ORDER BY lower(p.title), p.id`, params,
  );
  return rows;
}

export async function saveScreenSettings(
  account: Parameters<typeof canPerformGlobalAction>[0],
  input: ScreenSettingsInput,
): Promise<'forbidden' | 'invalid' | 'saved'> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const settings = parseScreenSettings(input);
  if (settings === null) return 'invalid';
  const { hidden, seconds, pageIds } = settings;
  try {
    return await inTransaction(async (client) => {
      // Holds back a second save until this one is through, so that both never mix their pages.
      await client.query('SELECT 1 FROM installation WHERE singleton = true FOR UPDATE');
      const params: unknown[] = [pageIds];
      const { rows: [readable] } = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM pages p WHERE p.id = ANY($1::bigint[]) AND ${readablePageSql(everyone, 'p', params)}`,
        params,
      );
      // A page restricted or deleted since the form was loaded changes nothing.
      if (readable!.count !== pageIds.length) return 'invalid' as const;
      await client.query(
        'UPDATE installation SET screen_hidden_parts = $1, screen_slide_seconds = $2 WHERE singleton = true', [hidden, seconds],
      );
      await client.query('DELETE FROM screen_pages');
      await client.query('INSERT INTO screen_pages (page_id) SELECT unnest($1::bigint[])', [pageIds]);
      return 'saved' as const;
    });
  } catch (error) {
    // Deleted between the check and the insert.
    if ((error as { code?: string }).code === '23503') return 'invalid';
    throw error;
  }
}
