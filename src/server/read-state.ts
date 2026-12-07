// Storing how far an account has read its chats and which announcements it has read.
import 'server-only';
import { chatAccess } from '@/domain/chat-permissions';
import { isEntityId } from '@/domain/entity-id';
import { loadChatTarget, type ChatRef } from './chat/access';
import { getDatabasePool, inTransaction } from './database';

type Actor = NonNullable<Parameters<typeof chatAccess>[0]> & { id: string };

// Raised when a referenced row was deleted between the check and the insert.
const isForeignKeyViolation = (error: unknown) => (error as { code?: string } | null)?.code === '23503';

export type MarkedChat = { chat: ChatRef; moved: boolean };

// Moves the account's read state of the message's chat up to this message. The message names its chat, so a
// client only sends its id. The read state never moves back: a late update from a second tab with an older
// message changes nothing (`moved: false`), also when both arrive at once, because the conflict update compares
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
    const { rowCount } = await client.query(
      `INSERT INTO chat_read_states (account_id, ${chatColumn}, last_read_created_at, last_read_message_id)
       SELECT $1, m.${chatColumn}, m.created_at, m.id FROM chat_messages m WHERE m.id = $2
       ON CONFLICT (account_id, ${chatColumn}) DO UPDATE
         SET last_read_created_at = EXCLUDED.last_read_created_at, last_read_message_id = EXCLUDED.last_read_message_id
         WHERE (EXCLUDED.last_read_created_at, EXCLUDED.last_read_message_id)
             > (chat_read_states.last_read_created_at, chat_read_states.last_read_message_id)
       RETURNING 1`,
      [actor.id, messageId],
    );
    return { chat, moved: rowCount === 1 };
  });
}

// Notes that the account has read the announcement. Every signed-in account may read announcements, withdrawn ones
// included, which keep their address. Repeating it changes nothing ('already-read'); the mark survives withdrawal and
// publishing again.
export async function markAnnouncementRead(
  accountId: string, announcementId: unknown,
): Promise<'not-found' | 'marked' | 'already-read'> {
  if (!isEntityId(announcementId)) return 'not-found';
  try {
    const { rows: [result] } = await getDatabasePool().query<{ found: boolean; added: boolean }>(
      `WITH target AS (SELECT id FROM announcements WHERE id = $2),
            stored AS (INSERT INTO announcement_reads (account_id, announcement_id)
                       SELECT $1, id FROM target ON CONFLICT DO NOTHING RETURNING 1)
       SELECT EXISTS (SELECT 1 FROM target) AS found, EXISTS (SELECT 1 FROM stored) AS added`,
      [accountId, announcementId],
    );
    if (!result?.found) return 'not-found';
    return result.added ? 'marked' : 'already-read';
  } catch (error) {
    if (isForeignKeyViolation(error)) return 'not-found';
    throw error;
  }
}
