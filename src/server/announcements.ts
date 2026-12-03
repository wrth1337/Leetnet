import 'server-only';
import { canCreateAnnouncement, canDeleteAnnouncement, canEditAnnouncement } from '@/domain/announcements';
import { normalizeContentInput } from '@/domain/content-input';
import { isEntityId } from '@/domain/entity-id';
import { withExcerpts, type ContentDetail, type ContentForEditor, type ContentResult, type ContentSummary } from './content';
import { getDatabasePool } from './database';

type Actor = Parameters<typeof canEditAnnouncement>[0] & { id: number | string };
export type AnnouncementDetail = ContentDetail & {
  withdrawn: boolean; authorFirstName: string; authorLastName: string;
};

export async function createAnnouncement(account: Actor, title: unknown, body: unknown): Promise<ContentResult> {
  if (!canCreateAnnouncement(account)) return 'forbidden';
  const input = normalizeContentInput(title, body);
  if (!input) return 'invalid';
  const { rows: [announcement] } = await getDatabasePool().query<{ id: string }>(
    'INSERT INTO announcements (author_id, title, body) VALUES ($1, $2, $3) RETURNING id::text AS id',
    [account.id, input.title, input.body],
  );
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
  return result.rowCount === 1 ? { id: announcementId } : 'not-found';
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
            a.first_name AS "authorFirstName", a.last_name AS "authorLastName",
            n.created_at AS "createdAt", n.withdrawn_at IS NOT NULL AS withdrawn
     FROM announcements n JOIN accounts a ON a.id = n.author_id WHERE n.id = $1`, [announcementId],
  );
  return announcement ?? null;
}

export type ActiveAnnouncement = ContentSummary & { commentCount: number };

export async function listActiveAnnouncements(): Promise<ActiveAnnouncement[]> {
  const { rows } = await getDatabasePool().query<Omit<ActiveAnnouncement, 'excerpt'> & { body: string }>(
    `SELECT n.id::text AS id, n.title, n.body, a.nickname AS "authorName", n.created_at AS "createdAt",
            (SELECT count(*)::int FROM announcement_comments c WHERE c.announcement_id = n.id) AS "commentCount"
     FROM announcements n JOIN accounts a ON a.id = n.author_id
     WHERE n.withdrawn_at IS NULL ORDER BY n.created_at DESC, n.id DESC`,
  );
  return withExcerpts(rows);
}

export type WithdrawnAnnouncement = { id: string; title: string; authorName: string; withdrawnAt: Date };

// The caller checks canEditAnnouncement: only those who can restore an announcement get the list.
export async function listWithdrawnAnnouncements(): Promise<WithdrawnAnnouncement[]> {
  const { rows } = await getDatabasePool().query<WithdrawnAnnouncement>(
    `SELECT n.id::text AS id, n.title, a.nickname AS "authorName", n.withdrawn_at AS "withdrawnAt"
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
  return result.rowCount === 1 ? 'deleted' : 'not-found';
}

// Withdrawing keeps the announcement and its address; only the home page stops showing it. Repeating either direction is harmless.
export async function setAnnouncementWithdrawn(
  account: Actor, announcementId: string, withdrawn: boolean,
): Promise<'forbidden' | 'not-found' | 'saved'> {
  if (!(await readAnnouncementForEditor(announcementId))) return 'not-found';
  if (!canEditAnnouncement(account)) return 'forbidden';
  const result = await getDatabasePool().query(
    'UPDATE announcements SET withdrawn_at = CASE WHEN $2::boolean THEN COALESCE(withdrawn_at, CURRENT_TIMESTAMP) END WHERE id = $1',
    [announcementId, withdrawn],
  );
  return result.rowCount === 1 ? 'saved' : 'not-found';
}
