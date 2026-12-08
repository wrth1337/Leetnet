import 'server-only';
import {
  canCreateAnnouncement, canDeleteAnnouncement, canEditAnnouncement, formatAnnouncementCursor, type AnnouncementCursor,
} from '@/domain/announcements';
import { normalizeContentInput } from '@/domain/content-input';
import { isEntityId } from '@/domain/entity-id';
import { formatDay, formatExactTime, formatRelativeTime } from '@/domain/time-format';
import { withExcerpts, type ContentDetail, type ContentForEditor, type ContentResult } from './content';
import { getDatabasePool } from './database';
import { publishToAll } from './realtime/hub';

type Actor = Parameters<typeof canEditAnnouncement>[0] & { id: number | string };
// Open bells load their entries again. The signal says nothing about the announcement, so everyone may get it.
const announcementsChanged = () => publishToAll('notifications:changed', {});
export type AnnouncementDetail = ContentDetail & {
  withdrawn: boolean; authorId: string; authorFirstName: string; authorLastName: string;
};

export async function createAnnouncement(account: Actor, title: unknown, body: unknown): Promise<ContentResult> {
  if (!canCreateAnnouncement(account)) return 'forbidden';
  const input = normalizeContentInput(title, body);
  if (!input) return 'invalid';
  const { rows: [announcement] } = await getDatabasePool().query<{ id: string }>(
    'INSERT INTO announcements (author_id, title, body) VALUES ($1, $2, $3) RETURNING id::text AS id',
    [account.id, input.title, input.body],
  );
  announcementsChanged();
  return { id: announcement!.id };
}

export async function updateAnnouncement(account: Actor, announcementId: string, title: unknown, body: unknown): Promise<ContentResult> {
  if (!(await readAnnouncementForEditor(announcementId))) return 'not-found';
  if (!canEditAnnouncement(account)) return 'forbidden';
  const input = normalizeContentInput(title, body);
  if (!input) return 'invalid';
  const result = await getDatabasePool().query(
    'UPDATE announcements SET title = $1, body = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
    [input.title, input.body, announcementId],
  );
  if (result.rowCount !== 1) return 'not-found';
  announcementsChanged();
  return { id: announcementId };
}

export async function readAnnouncementForEditor(announcementId: string): Promise<ContentForEditor | null> {
  if (!isEntityId(announcementId)) return null;
  const { rows: [announcement] } = await getDatabasePool().query<ContentForEditor>(
    'SELECT id::text AS id, title, body FROM announcements WHERE id = $1', [announcementId],
  );
  return announcement ?? null;
}

export async function readAnnouncement(announcementId: string): Promise<AnnouncementDetail | null> {
  if (!isEntityId(announcementId)) return null;
  const { rows: [announcement] } = await getDatabasePool().query<AnnouncementDetail>(
    `SELECT n.id::text AS id, n.title, n.body, a.nickname AS "authorName",
            n.author_id::text AS "authorId", a.first_name AS "authorFirstName", a.last_name AS "authorLastName",
            n.created_at AS "createdAt", n.withdrawn_at IS NOT NULL AS withdrawn
     FROM announcements n JOIN accounts a ON a.id = n.author_id WHERE n.id = $1`, [announcementId],
  );
  return announcement ?? null;
}

// An announcement as lists show it. The times are spelled out here; the age is the one at the time of loading.
export type AnnouncementEntry = {
  id: string; title: string; excerpt: string; authorId: string; authorName: string; commentCount: number;
  publishedAt: string; publishedExact: string; publishedAge: string;
};
export type AnnouncementList = { announcements: AnnouncementEntry[]; nextCursor: string | null };

// The `limit` newest published announcements, or the newest ones after `before`. `nextCursor` null: nothing older.
export async function listActiveAnnouncements(limit: number, before: AnnouncementCursor | null = null): Promise<AnnouncementList> {
  const { rows } = await getDatabasePool().query<{
    id: string; title: string; body: string; authorId: string; authorName: string; createdAt: Date; micros: string; commentCount: number;
  }>(
    `SELECT n.id::text AS id, n.title, n.body, n.author_id::text AS "authorId", a.nickname AS "authorName", n.created_at AS "createdAt",
            (extract(epoch FROM n.created_at) * 1000000)::bigint::text AS micros,
            (SELECT count(*)::int FROM announcement_comments c WHERE c.announcement_id = n.id) AS "commentCount"
     FROM announcements n JOIN accounts a ON a.id = n.author_id
     WHERE n.withdrawn_at IS NULL
       ${before ? `AND (n.created_at, n.id) < (timestamptz 'epoch' + $2::bigint * interval '1 microsecond', $3::bigint)` : ''}
     ORDER BY n.created_at DESC, n.id DESC LIMIT $1`,
    // One more than asked for tells whether there is anything older.
    before ? [limit + 1, before.micros, before.id] : [limit + 1],
  );
  const shown = rows.slice(0, limit);
  const last = shown.at(-1);
  const now = Date.now();
  return {
    announcements: withExcerpts(shown).map(({ id, title, excerpt, authorId, authorName, commentCount, createdAt }) => ({
      id, title, excerpt, authorId, authorName, commentCount,
      publishedAt: createdAt.toISOString(),
      publishedExact: formatExactTime(createdAt),
      publishedAge: formatRelativeTime(createdAt.getTime(), now) ?? formatDay(createdAt),
    })),
    nextCursor: rows.length > limit && last ? formatAnnouncementCursor(last) : null,
  };
}

export type WithdrawnAnnouncement = { id: string; title: string; authorId: string; authorName: string; withdrawnAt: Date };

// The caller checks canEditAnnouncement: only those who can restore an announcement get the list.
export async function listWithdrawnAnnouncements(): Promise<WithdrawnAnnouncement[]> {
  const { rows } = await getDatabasePool().query<WithdrawnAnnouncement>(
    `SELECT n.id::text AS id, n.title, n.author_id::text AS "authorId", a.nickname AS "authorName", n.withdrawn_at AS "withdrawnAt"
     FROM announcements n JOIN accounts a ON a.id = n.author_id
     WHERE n.withdrawn_at IS NOT NULL ORDER BY n.withdrawn_at DESC, n.id DESC`,
  );
  return rows;
}

export type AdminAnnouncementRow = { id: string; title: string; authorName: string; updatedAt: Date; withdrawn: boolean };

export async function listAnnouncementsForAdmin(): Promise<AdminAnnouncementRow[]> {
  const { rows } = await getDatabasePool().query<AdminAnnouncementRow>(
    `SELECT n.id::text AS id, n.title, a.nickname AS "authorName", n.updated_at AS "updatedAt", n.withdrawn_at IS NOT NULL AS withdrawn
     FROM announcements n JOIN accounts a ON a.id = n.author_id ORDER BY n.created_at DESC, n.id DESC`,
  );
  return rows;
}

export async function deleteAnnouncement(account: Actor, announcementId: string): Promise<'forbidden' | 'not-found' | 'deleted'> {
  if (!canDeleteAnnouncement(account)) return 'forbidden';
  if (!isEntityId(announcementId)) return 'not-found';
  const result = await getDatabasePool().query('DELETE FROM announcements WHERE id = $1', [announcementId]);
  if (result.rowCount !== 1) return 'not-found';
  announcementsChanged();
  return 'deleted';
}

// Withdrawing keeps the announcement and its address; only the home page and the overview stop showing it. Repeating either direction is harmless.
export async function setAnnouncementWithdrawn(
  account: Actor, announcementId: string, withdrawn: boolean,
): Promise<'forbidden' | 'not-found' | 'saved'> {
  if (!(await readAnnouncementForEditor(announcementId))) return 'not-found';
  if (!canEditAnnouncement(account)) return 'forbidden';
  const result = await getDatabasePool().query(
    'UPDATE announcements SET withdrawn_at = CASE WHEN $2::boolean THEN COALESCE(withdrawn_at, CURRENT_TIMESTAMP) END WHERE id = $1',
    [announcementId, withdrawn],
  );
  if (result.rowCount !== 1) return 'not-found';
  announcementsChanged();
  return 'saved';
}
