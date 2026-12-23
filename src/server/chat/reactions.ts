// Reactions to messages of rooms and direct conversations: toggling one and distributing the result.
import 'server-only';
import type pg from 'pg';
import { canAccessChat, readableSince, type ChatTarget } from '@/domain/chat-permissions';
import { isEntityId } from '@/domain/entity-id';
import { chatReactionLimit } from '@/domain/rate-limit';
import { isReactionEmoji, type MessageReaction } from '@/domain/reactions';
import { inTransaction, utcTimestamp } from '../database';
import { takeSlot } from '../rate-limiter';
import { publishToAccount, publishToRoom } from '../realtime/hub';
import { loadChatTarget, type ChatActor } from './access';

// The reactions of the message `m`, as a JSON list of MessageReaction. Shared with the history query.
export const reactionsSql = `COALESCE((
  SELECT json_agg(json_build_object('emoji', g.emoji, 'accounts', g.accounts) ORDER BY g.first_at, g.emoji)
  FROM (
    SELECT r.emoji, min(r.created_at) AS first_at,
           json_agg(json_build_object('id', r.account_id::text, 'nickname', x.nickname) ORDER BY r.created_at, r.account_id) AS accounts
    FROM chat_message_reactions r JOIN accounts x ON x.id = r.account_id
    WHERE r.message_id = m.id GROUP BY r.emoji
  ) g
), '[]')`;

type MessageRow = { roomId: string | null; conversationId: string | null; createdAt: string; removed: boolean };

// Toggles the reaction of the acting account and returns the message's reactions afterwards. Needs the right to read
// the chat from the time the message was written on, and no moderation removal. Unknown, unreadable and removed
// messages look the same.
export async function toggleReaction(
  actor: ChatActor & { id: string }, messageId: unknown, emoji: unknown,
): Promise<'not-found' | 'invalid' | 'rate-limited' | { messageId: string; reactions: MessageReaction[] }> {
  if (!isEntityId(messageId) || !isReactionEmoji(emoji)) return 'invalid';
  const id = String(messageId);
  if (!takeSlot(`react:${actor.id}`, chatReactionLimit)) return 'rate-limited';
  const outcome = await inTransaction(async (client) => {
    // The shared lock makes a concurrent moderation removal wait until the commit, which deletes the new row afterwards.
    const { rows: [message] } = await client.query<MessageRow>(
      `SELECT room_id::text AS "roomId", conversation_id::text AS "conversationId", ${utcTimestamp('created_at')} AS "createdAt",
              removed_at IS NOT NULL AS removed
       FROM chat_messages WHERE id = $1 FOR SHARE`, [id]);
    if (!message || message.removed) return 'not-found';
    const chat = message.roomId !== null
      ? { kind: 'room' as const, id: message.roomId } : { kind: 'direct' as const, id: message.conversationId! };
    const target = await loadChatTarget(chat, client);
    if (!target || !canAccessChat(actor, target, 'read')) return 'not-found';
    const since = readableSince(actor, target);
    if (since !== null && message.createdAt < since) return 'not-found';
    const { rowCount: removed } = await client.query(
      'DELETE FROM chat_message_reactions WHERE message_id = $1 AND account_id = $2 AND emoji = $3', [id, actor.id, emoji]);
    if (!removed) {
      await client.query(
        'INSERT INTO chat_message_reactions (message_id, account_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [id, actor.id, emoji]);
    }
    return { chat, target, reactions: await loadReactions(client, id) };
  });
  if (typeof outcome === 'string') return outcome;
  const { chat, target, reactions } = outcome;
  // Only the readers of this one chat learn of it. Nobody is notified.
  publishTo(chat, target, 'chat:reactions', { chat, messageId: id, reactions });
  return { messageId: id, reactions };
}

async function loadReactions(client: pg.PoolClient, messageId: string): Promise<MessageReaction[]> {
  const { rows: [row] } = await client.query<{ reactions: MessageReaction[] }>(
    `SELECT ${reactionsSql} AS reactions FROM chat_messages m WHERE m.id = $1`, [messageId]);
  return row!.reactions;
}

function publishTo(chat: { kind: 'room' | 'direct'; id: string }, target: ChatTarget, event: string, payload: object) {
  if (target.kind === 'room') publishToRoom(chat.id, event, payload);
  else for (const accountId of target.participantIds) publishToAccount(String(accountId), event, { ...payload, participantIds: target.participantIds });
}
