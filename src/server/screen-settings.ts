// How the projector view is set up, and the pages that can be shown on it.
import 'server-only';
import type { PoolClient } from 'pg';
import { parseVersion, type VersionConflict } from '@/domain/edit-version';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { parseScreenSettings, type ScreenPart, type ScreenSettings, type ScreenSettingsInput } from '@/domain/screen';
import { recordAdminEvent } from './admin-events';
import { getDatabasePool, inTransaction } from './database';
import { pageImagesSql } from './page-images';
import { readablePageSql } from './page-read-access';
import type { PageImageInfo } from '@/domain/page-images';

// The projector shows only what everyone may read, so its pages are those open to an account without groups.
const everyone = { id: '0', groups: [] };

type ScreenPage = { id: string; title: string; body: string; images: PageImageInfo[] };

// The settings and, in the same query, the chosen pages as long as everyone may read them, ordered by title.
export async function readScreenSetup(
  client: Pick<PoolClient, 'query'> = getDatabasePool(),
): Promise<ScreenSettings & { version: number; pages: ScreenPage[] }> {
  const params: unknown[] = [];
  const { rows: [row] } = await client.query<
    { hidden: ScreenPart[]; seconds: number; version: number; pages: ScreenPage[] }
  >(
    `SELECT i.screen_hidden_parts AS hidden, i.screen_slide_seconds AS seconds, i.screen_version AS version, COALESCE((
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

type ScreenOutdated = { outdated: VersionConflict<ScreenSettings> };

// Why settings loaded at `version` must not be saved; settings that are stored as sent count as saved. Call it with
// the installation locked.
async function outdatedScreenSettings(
  client: PoolClient, version: number, sent: ScreenSettings,
): Promise<ScreenOutdated | { saved: number } | null> {
  const stored = await readScreenSetup(client);
  const { hidden, seconds, pageIds } = stored;
  const sameSet = (left: readonly string[], right: readonly string[]) =>
    left.length === right.length && left.every((item) => right.includes(item));
  if (seconds === sent.seconds && sameSet(hidden, sent.hidden) && sameSet(pageIds, sent.pageIds)) {
    return { saved: stored.version };
  }
  if (stored.version === version) return null;
  const { rows: [last] } = await client.query<{ editedAt: Date; editedBy: string | null }>(
    `SELECT i.screen_edited_at AS "editedAt", a.nickname AS "editedBy"
     FROM installation i LEFT JOIN accounts a ON a.id = i.screen_edited_by WHERE i.singleton = true`,
  );
  return {
    outdated: {
      version: stored.version, changedBy: last!.editedBy, changedAt: last!.editedAt.toISOString(),
      current: { hidden, seconds, pageIds },
    },
  };
}

// `saved` is the version the settings have now.
export async function saveScreenSettings(
  account: Parameters<typeof canPerformGlobalAction>[0] & { id: string },
  loadedVersion: unknown,
  input: ScreenSettingsInput,
): Promise<'forbidden' | 'invalid' | 'version-missing' | ScreenOutdated | { saved: number }> {
  if (!canPerformGlobalAction(account, adminDashboardAction)) return 'forbidden';
  const settings = parseScreenSettings(input);
  if (settings === null) return 'invalid';
  // Without the version there is nothing to compare with, and saving would overwrite blindly.
  const version = parseVersion(loadedVersion);
  if (version === null) return 'version-missing';
  const { hidden, seconds, pageIds } = settings;
  try {
    return await inTransaction(async (client) => {
      // Holds back a second save until this one is through, so that both never mix their pages.
      await client.query('SELECT 1 FROM installation WHERE singleton = true FOR UPDATE');
      // Answered before the pages are checked, which would judge choices made on the outdated settings.
      const outdated = await outdatedScreenSettings(client, version, settings);
      if (outdated) return outdated;
      const params: unknown[] = [pageIds];
      const { rows: [readable] } = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM pages p WHERE p.id = ANY($1::bigint[]) AND ${readablePageSql(everyone, 'p', params)}`,
        params,
      );
      // A page restricted or deleted since the form was loaded changes nothing.
      if (readable!.count !== pageIds.length) return 'invalid' as const;
      await client.query(
        `UPDATE installation SET screen_hidden_parts = $1, screen_slide_seconds = $2, screen_version = screen_version + 1,
           screen_edited_at = CURRENT_TIMESTAMP, screen_edited_by = $3 WHERE singleton = true`,
        [hidden, seconds, account.id],
      );
      await client.query('DELETE FROM screen_pages');
      await client.query('INSERT INTO screen_pages (page_id) SELECT unnest($1::bigint[])', [pageIds]);
      await recordAdminEvent(client, account, {
        action: 'setting.screen-changed', details: { hidden, seconds, pages: pageIds.length },
      });
      return { saved: version + 1 };
    });
  } catch (error) {
    // Deleted between the check and the insert.
    if ((error as { code?: string }).code === '23503') return 'invalid';
    throw error;
  }
}
