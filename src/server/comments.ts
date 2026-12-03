import 'server-only';
import { acceptsComments, canDeleteComment, normalizeComment } from '@/domain/comments';
import { isEntityId } from '@/domain/entity-id';
import { getDatabasePool, inTransaction } from './database';

type Actor = NonNullable<Parameters<typeof canDeleteComment>[0]>;

export type Comment = {
  id: string; authorId: string; authorName: string; authorFirstName: string; authorLastName: string; body: string; createdAt: Date;
};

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
): Promise<'not-found' | 'withdrawn' | 'invalid' | { id: string }> {
  if (!isEntityId(announcementId)) return 'not-found';
  const body = normalizeComment(input);
  return inTransaction(async (client) => {
    // The shared lock makes a concurrent withdrawal or deletion wait, so the check holds until the commit.
    const { rows: [announcement] } = await client.query<{ withdrawn: boolean }>(
      'SELECT withdrawn_at IS NOT NULL AS withdrawn FROM announcements WHERE id = $1 FOR SHARE', [announcementId],
    );
    if (!announcement) return 'not-found';
    if (!acceptsComments(announcement)) return 'withdrawn';
    if (body === null) return 'invalid';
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
  const { rows: [comment] } = await getDatabasePool().query<{ authorId: string }>(
    'SELECT author_id::text AS "authorId" FROM announcement_comments WHERE id = $1 AND announcement_id = $2',
    [commentId, announcementId],
  );
  if (!comment) return 'not-found';
  if (!canDeleteComment(account, comment)) return 'forbidden';
  const result = await getDatabasePool().query('DELETE FROM announcement_comments WHERE id = $1', [commentId]);
  return result.rowCount === 1 ? 'deleted' : 'not-found';
}
