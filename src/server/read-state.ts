// Storing how far an account has read its chats, which announcements it has read and which invitations and reported
// results it has seen.
import 'server-only';
import type { GroupViewer } from '@/domain/audience';
import { chatAccess } from '@/domain/chat-permissions';
import type { ChatTargetRef } from '@/domain/chat-targets';
import { isEntityId } from '@/domain/entity-id';
import type { ReadPosition } from '@/domain/unread';
import { visibleAnnouncementSql } from './announcement-access';
import { loadChatTarget, type ChatRef } from './chat/access';
import { getDatabasePool, inTransaction, utcTimestamp } from './database';
import { openReportSql, reportRecipientSql } from './tournament-change';

type Actor = NonNullable<Parameters<typeof chatAccess>[0]> & { id: string };

// Raised when a referenced row was deleted between the check and the insert.
const isForeignKeyViolation = (error: unknown) => (error as { code?: string } | null)?.code === '23503';

// `movedTo`: the new read position, if it moved; `target` names the chat as this account's browser does.
export type MarkedChat = { target: ChatTargetRef; movedTo: ReadPosition | null };

// Moves the account's read state of the message's chat up to this message. The message names its chat, so a
// client only sends its id. The read state never moves back: a late update from a second tab with an older
// message changes nothing (`movedTo: null`), also when both arrive at once, because the conflict update compares
// against the locked current row. A removed message still marks a position. Unknown messages and messages of
// chats the account cannot read look the same, so a guessed id reveals nothing.
export async function markChatReadUpTo(actor: Actor, messageId: unknown): Promise<'not-found' | MarkedChat> {
  if (!isEntityId(messageId)) return 'not-found';
  return inTransaction(async (client) => {
    const { rows: [message] } = await client.query<{ roomId: string | null; conversationId: string | null }>(
      'SELECT room_id::text AS "roomId", conversation_id::text AS "conversationId" FROM chat_messages WHERE id = $1',
      [messageId],
    );
    if (!message) return 'not-found';
    const chat: ChatRef = message.roomId ? { kind: 'room', id: message.roomId } : { kind: 'direct', id: message.conversationId! };
    // The shared lock makes a concurrent deletion of the room, and with it the message, wait until the commit.
    // Direct conversations and their messages are never deleted.
    if (chat.kind === 'room') await client.query('SELECT 1 FROM chat_rooms WHERE id = $1 FOR SHARE', [chat.id]);
    const target = await loadChatTarget(chat, client);
    if (!target || chatAccess(actor, target) === 'none') return 'not-found';

    const chatColumn = chat.kind === 'room' ? 'room_id' : 'conversation_id';
    // The key is copied in SQL, so created_at keeps its microseconds. A refused update returns no row.
    const { rows: [movedTo] } = await client.query<ReadPosition>(
      `INSERT INTO chat_read_states (account_id, ${chatColumn}, last_read_created_at, last_read_message_id)
       SELECT $1, m.${chatColumn}, m.created_at, m.id FROM chat_messages m WHERE m.id = $2
       ON CONFLICT (account_id, ${chatColumn}) DO UPDATE
         SET last_read_created_at = EXCLUDED.last_read_created_at, last_read_message_id = EXCLUDED.last_read_message_id
         WHERE (EXCLUDED.last_read_created_at, EXCLUDED.last_read_message_id)
             > (chat_read_states.last_read_created_at, chat_read_states.last_read_message_id)
       RETURNING ${utcTimestamp('last_read_created_at')} AS "createdAt", last_read_message_id::text AS id`,
      [actor.id, messageId],
    );
    const named: ChatTargetRef = target.kind === 'room'
      ? { kind: 'room', id: chat.id } : { kind: 'direct', accountId: String(target.participantIds.find((id) => String(id) !== String(actor.id))) };
    return { target: named, movedTo: movedTo ?? null };
  });
}

// Notes that the account has read the announcement. Withdrawn ones count too, they keep their address; one the account
// may not see looks like an unknown one. Repeating it changes nothing ('already-read'); the mark survives withdrawal
// and publishing again.
export async function markAnnouncementRead(
  viewer: GroupViewer, announcementId: unknown,
): Promise<'not-found' | 'marked' | 'already-read'> {
  if (!isEntityId(announcementId)) return 'not-found';
  const params: unknown[] = [viewer.id, announcementId];
  try {
    const { rows: [result] } = await getDatabasePool().query<{ found: boolean; added: boolean }>(
      `WITH target AS (SELECT n.id FROM announcements n WHERE n.id = $2 AND ${visibleAnnouncementSql(viewer, 'n', params)}),
            stored AS (INSERT INTO announcement_reads (account_id, announcement_id)
                       SELECT $1, id FROM target ON CONFLICT DO NOTHING RETURNING 1)
       SELECT EXISTS (SELECT 1 FROM target) AS found, EXISTS (SELECT 1 FROM stored) AS added`,
      params,
    );
    if (!result?.found) return 'not-found';
    return result.added ? 'marked' : 'already-read';
  } catch (error) {
    if (isForeignKeyViolation(error)) return 'not-found';
    throw error;
  }
}

// Notes that the account has seen its invitation into the team; it stays open. Someone else's invitation is not found.
export async function markInvitationRead(accountId: string, teamId: unknown): Promise<boolean> {
  if (!isEntityId(teamId)) return false;
  const { rowCount } = await getDatabasePool().query(
    `UPDATE tournament_team_invitations SET read_at = CURRENT_TIMESTAMP
     WHERE team_id = $1 AND account_id = $2 AND read_at IS NULL`,
    [teamId, accountId],
  );
  return rowCount === 1;
}

// Notes that the account has seen the report it is asked to answer; it stays open. A report that changed since, or
// that waits for someone else, is not marked.
export async function markResultRead(accountId: string, matchId: unknown, revision: number): Promise<boolean> {
  if (!isEntityId(matchId)) return false;
  const { rowCount } = await getDatabasePool().query(
    `UPDATE tournament_match_reports r SET read_by = $2, read_at = CURRENT_TIMESTAMP
     FROM tournament_matches m JOIN tournaments t ON t.id = m.tournament_id
     WHERE m.id = r.match_id AND r.match_id = $1 AND r.revision = $3 AND r.read_by IS DISTINCT FROM $2
       AND ${openReportSql('t', 'm', 'r')} AND ${reportRecipientSql('m', 'r')} = $2`,
    [matchId, accountId, revision],
  );
  return rowCount === 1;
}
