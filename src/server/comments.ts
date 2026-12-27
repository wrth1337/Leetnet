import 'server-only';
import { acceptsComments, canDeleteComment, normalizeComment } from '@/domain/comments';
import type { GroupViewer } from '@/domain/audience';
import { isEntityId } from '@/domain/entity-id';
import { commentLimit } from '@/domain/rate-limit';
import { visibleAnnouncementSql } from './announcement-access';
import { recordAdminEvent } from './admin-events';
import { getDatabasePool, inTransaction } from './database';
import { takeSlot } from './rate-limiter';

type Actor = NonNullable<Parameters<typeof canDeleteComment>[0]> & GroupViewer;

export type Comment = {
  id: string; authorId: string; authorName: string; authorFirstName: string; authorLastName: string; body: string; createdAt: Date;
};

// The caller has read the announcement for its viewer.
export async function listComments(announcementId: string): Promise<Comment[]> {
  const { rows } = await getDatabasePool().query<Comment>(
    `SELECT c.id::text AS id, c.author_id::text AS "authorId", a.nickname AS "authorName",
            a.first_name AS "authorFirstName", a.last_name AS "authorLastName", c.body, c.created_at AS "createdAt"
     FROM announcement_comments c JOIN accounts a ON a.id = c.author_id
     WHERE c.announcement_id = $1 ORDER BY c.created_at, c.id`, [announcementId],
  );
  return rows;
}

export async function addComment(
  account: Actor, announcementId: string, input: unknown,
): Promise<'not-found' | 'withdrawn' | 'invalid' | 'rate-limited' | { id: string }> {
  if (!isEntityId(announcementId)) return 'not-found';
  const body = normalizeComment(input);
  return inTransaction(async (client) => {
    // The shared lock makes a concurrent withdrawal or deletion wait, so the check holds until the commit.
    const params: unknown[] = [announcementId];
    const { rows: [announcement] } = await client.query<{ withdrawn: boolean }>(
      `SELECT n.withdrawn_at IS NOT NULL AS withdrawn FROM announcements n
       WHERE n.id = $1 AND ${visibleAnnouncementSql(account, 'n', params)} FOR SHARE`, params,
    );
    if (!announcement) return 'not-found';
    if (!acceptsComments(announcement)) return 'withdrawn';
    if (body === null) return 'invalid';
    if (!takeSlot(`comment:${account.id}`, commentLimit)) return 'rate-limited';
    const { rows: [comment] } = await client.query<{ id: string }>(
      'INSERT INTO announcement_comments (announcement_id, author_id, body) VALUES ($1, $2, $3) RETURNING id::text AS id',
      [announcementId, account.id, body],
    );
    return { id: comment!.id };
  });
}

export async function deleteComment(
  account: Actor, announcementId: string, commentId: string,
): Promise<'not-found' | 'forbidden' | 'deleted'> {
  if (!isEntityId(announcementId) || !isEntityId(commentId)) return 'not-found';
  const params: unknown[] = [commentId, announcementId];
  const { rows: [comment] } = await getDatabasePool().query<{ authorId: string; author: string; title: string }>(
    `SELECT c.author_id::text AS "authorId", a.nickname AS author, n.title FROM announcement_comments c
     JOIN announcements n ON n.id = c.announcement_id JOIN accounts a ON a.id = c.author_id
     WHERE c.id = $1 AND c.announcement_id = $2 AND ${visibleAnnouncementSql(account, 'n', params)}`, params,
  );
  if (!comment) return 'not-found';
  if (!canDeleteComment(account, comment)) return 'forbidden';
  return inTransaction(async (client) => {
    const { rowCount } = await client.query('DELETE FROM announcement_comments WHERE id = $1', [commentId]);
    if (rowCount !== 1) return 'not-found';
    // Taking back one's own comment is no moderation.
    if (comment.authorId !== String(account.id)) {
      await recordAdminEvent(client, account, {
        action: 'comment.deleted', target: { id: commentId },
        details: { author: { id: comment.authorId, name: comment.author }, announcement: { id: announcementId, name: comment.title } },
      });
    }
    return 'deleted';
  });
}
