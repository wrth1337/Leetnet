// Reading and sending messages of rooms and direct conversations.
import 'server-only';
import type pg from 'pg';
import { canAccessChat, chatAccess, readableSince, type ChatAccess, type ChatTarget } from '@/domain/chat-permissions';
import {
  isClientMessageId, isMessageTooLong, messagePageSize, messageSyncLimit, newestPageSize, normalizeMessage,
  type ChatMessage, type SendRejection, type SyncPage,
} from '@/domain/chat-messages';
import type { ChatTargetRef } from '@/domain/chat-targets';
import type { Language } from '@/domain/i18n/languages';
import { roomLabel } from '@/domain/room-name';
import { chatSendLimit } from '@/domain/rate-limit';
import { initialsOf } from '@/domain/initials';
import { isEntityId } from '@/domain/entity-id';
import { getDatabasePool, inTransaction, utcTimestamp } from '../database';
import { takeSlot } from '../rate-limiter';
import { publishToAccount, publishToRoom } from '../realtime/hub';
import { isAdminAccountSql } from '../groups';
import { loadFirstUnread } from '../unread';
import { loadChatTarget, loadNamedRoom, type ChatRef } from './access';
import { findConversationId, loadDirectChat } from './direct';

type Actor = NonNullable<Parameters<typeof canAccessChat>[0]> & { id: string; readBaselineAt: string };

export type Room = { id: string; name: string };

// The system room under the name of the language.
export async function readSystemRoom(language: Language): Promise<Room> {
  const { rows: [room] } = await getDatabasePool().query<Room>('SELECT id::text AS id, name FROM chat_rooms WHERE is_system');
  if (!room) throw new Error('The system room is missing.');
  return { ...room, name: roomLabel(language, { name: room.name, isSystem: true }) };
}

// The room as this account may see it, or null: unknown and unreadable rooms look the same.
export async function loadRoom(actor: Actor, id: string, language: Language): Promise<(Room & { access: Exclude<ChatAccess, 'none'> }) | null> {
  const room = await loadNamedRoom(id);
  const access = room ? chatAccess(actor, room.target) : 'none';
  return room && access !== 'none' ? { id: room.id, name: roomLabel(language, room), access } : null;
}

type MessageRow = {
  id: string; clientMessageId: string; senderId: string; nickname: string; firstName: string; lastName: string;
  isAdmin: boolean; body: string | null; createdAt: string;
};

const selectMessages = `
  SELECT m.id::text AS id, m.client_message_id::text AS "clientMessageId", m.sender_id::text AS "senderId",
         a.nickname, a.first_name AS "firstName", a.last_name AS "lastName", m.body,
         ${isAdminAccountSql('a.id')} AS "isAdmin",
         ${utcTimestamp('m.created_at')} AS "createdAt"
  FROM chat_messages m JOIN accounts a ON a.id = m.sender_id`;

const toMessage = ({ id, clientMessageId, senderId, nickname, firstName, lastName, isAdmin, body, createdAt }: MessageRow): ChatMessage => ({
  id, clientMessageId, body, createdAt,
  sender: { id: senderId, nickname, isAdmin, initials: initialsOf(firstName, lastName, nickname) },
});

const chatColumn = (chat: ChatRef) => chat.kind === 'room' ? 'room_id' : 'conversation_id';

// Which part of the history is asked for: the newest page, the page before a message, or after a lost
// connection everything from a message on.
export type HistoryCursor = { before: string } | { since: string } | null;

// `firstUnreadId`: only on the newest page, and only if something is unread.
type History = { messages: ChatMessage[]; complete: boolean; firstUnreadId?: string } | SyncPage;

// The newest messages of a chat, or those before the message `before`, oldest first; `complete` tells that
// nothing older exists. The newest page reaches back to the first unread message and names it. With `since`: that message and all newer ones, up to the sync limit; `upToDate` tells
// that nothing newer was left out.
// `known`: the chat's target, for a caller that has just loaded it.
export async function listMessages(
  actor: Actor, chat: ChatRef, cursor: HistoryCursor, known?: ChatTarget,
): Promise<'not-found' | 'invalid-cursor' | History> {
  const target = known ?? await loadChatTarget(chat);
  const access = target ? chatAccess(actor, target) : 'none';
  if (access === 'none') return 'not-found';
  const pool = getDatabasePool();
  const anchor = cursor && ('before' in cursor ? cursor.before : cursor.since);
  if (anchor !== null) {
    if (!isEntityId(anchor)) return 'invalid-cursor';
    const { rowCount } = await pool.query(
      `SELECT 1 FROM chat_messages WHERE id = $1 AND ${chatColumn(chat)} = $2`, [anchor, chat.id]);
    if (!rowCount) return 'invalid-cursor';
  }
  const position = '(SELECT created_at, id FROM chat_messages WHERE id = $3)';
  if (cursor && 'since' in cursor) {
    // One more than the limit shows whether newer messages were left out.
    const { rows } = await pool.query<MessageRow>(
      `${selectMessages} WHERE m.${chatColumn(chat)} = $1 AND (m.created_at, m.id) >= ${position}
       ORDER BY m.created_at, m.id LIMIT $2`,
      [chat.id, messageSyncLimit + 1, cursor.since],
    );
    return { messages: rows.slice(0, messageSyncLimit).map(toMessage), upToDate: rows.length <= messageSyncLimit };
  }
  const older = anchor === null ? '' : `AND (m.created_at, m.id) < ${position}`;
  // Asked before the page is loaded; reading it moves the position only later.
  const unread = anchor === null
    ? await loadFirstUnread(actor, { ...chat, since: readableSince(actor, target!) }, messageSyncLimit) : null;
  const size = unread ? newestPageSize(unread.fromHere) : messagePageSize;
  const { rows } = await pool.query<MessageRow>(
    `${selectMessages} WHERE m.${chatColumn(chat)} = $1 ${older} ORDER BY m.created_at DESC, m.id DESC LIMIT $2`,
    // One more than a page shows whether older messages exist.
    anchor === null ? [chat.id, size + 1] : [chat.id, size + 1, anchor],
  );
  return {
    messages: rows.slice(0, size).reverse().map(toMessage),
    complete: rows.length <= size,
    ...(unread && { firstUnreadId: unread.id }),
  };
}

// The history with one person; empty while the conversation does not exist yet.
export async function listDirectMessages(
  actor: Actor, accountId: string, cursor: HistoryCursor,
): ReturnType<typeof listMessages> {
  const direct = await loadDirectChat(actor, accountId);
  if (!direct || direct === 'self') return 'not-found';
  if (direct.conversationId !== null) {
    const target: ChatTarget = { kind: 'direct', participantIds: [actor.id, direct.partner.id] };
    return listMessages(actor, { kind: 'direct', id: direct.conversationId }, cursor, target);
  }
  // No message can be named yet.
  return cursor === null ? { messages: [], complete: true } : 'invalid-cursor';
}

// The send id was already used in another chat; thrown so that nothing of this attempt is kept.
class SendIdTaken extends Error {}

// Stores the message, or finds the one stored earlier under the same send id.
async function storeMessage(client: pg.PoolClient, senderId: string, chat: ChatRef, clientMessageId: string, body: string) {
  const inserted = await client.query(
    `INSERT INTO chat_messages (sender_id, ${chatColumn(chat)}, client_message_id, body) VALUES ($1, $2, $3, $4)
     ON CONFLICT (sender_id, client_message_id) DO NOTHING`,
    [senderId, chat.id, clientMessageId, body],
  );
  const { rows: [row] } = await client.query<MessageRow>(
    `${selectMessages} WHERE m.sender_id = $1 AND m.client_message_id = $2 AND m.${chatColumn(chat)} = $3`,
    [senderId, clientMessageId, chat.id],
  );
  if (!row) throw new SendIdTaken();
  return { chat, message: toMessage(row), isNew: inserted.rowCount === 1 };
}

type Rejection = Exclude<SendRejection, 'rate-limited'>;
// `participantIds` is set for direct conversations.
type Stored = Awaited<ReturnType<typeof storeMessage>> & { participantIds?: string[] };

// The text as it is stored, with its send id; or why it cannot be stored.
function readMessage(clientMessageId: unknown, input: unknown) {
  const body = normalizeMessage(input);
  if (body === null) return isMessageTooLong(input) ? 'too-long' : 'invalid';
  return isClientMessageId(clientMessageId) ? { clientMessageId, body } : 'invalid';
}

async function storeInRoom(
  client: pg.PoolClient, actor: Actor, roomId: string, clientMessageId: unknown, input: unknown,
): Promise<Rejection | Stored> {
  if (!isEntityId(roomId)) return 'not-found';
  const chat: ChatRef = { kind: 'room', id: roomId };
  // The shared lock makes a concurrent deletion of the room wait until the commit.
  await client.query('SELECT 1 FROM chat_rooms WHERE id = $1 FOR SHARE', [roomId]);
  const target = await loadChatTarget(chat, client);
  if (!target || !canAccessChat(actor, target, 'read')) return 'not-found';
  if (!canAccessChat(actor, target, 'write')) return 'forbidden';
  const message = readMessage(clientMessageId, input);
  if (typeof message === 'string') return message;
  return storeMessage(client, actor.id, chat, message.clientMessageId, message.body);
}

// The first message creates the conversation in the same transaction. When both start at once, the second
// insert of the pair waits for the first one and then joins its conversation.
async function storeDirect(
  client: pg.PoolClient, actor: Actor, accountId: string, clientMessageId: unknown, input: unknown,
): Promise<Rejection | Stored> {
  const direct = await loadDirectChat(actor, accountId, client, true);
  if (!direct || direct === 'self') return 'not-found';
  if (direct.access !== 'write') return 'forbidden';
  const message = readMessage(clientMessageId, input);
  if (typeof message === 'string') return message;
  let id = direct.conversationId;
  if (id === null) {
    await client.query(
      `INSERT INTO direct_conversations (first_account_id, second_account_id)
       VALUES (LEAST($1::bigint, $2::bigint), GREATEST($1::bigint, $2::bigint))
       ON CONFLICT (first_account_id, second_account_id) DO NOTHING`,
      [actor.id, direct.partner.id],
    );
    id = await findConversationId(client, actor.id, direct.partner.id);
    if (id === null) throw new Error('The conversation could not be created.');
  }
  const stored = await storeMessage(client, actor.id, { kind: 'direct', id }, message.clientMessageId, message.body);
  return { ...stored, participantIds: [actor.id, direct.partner.id] };
}

export type SendResult = SendRejection | { message: ChatMessage };

// Stores a message and distributes it after the commit. The client chooses `clientMessageId`;
// repeating it returns the stored message without storing or distributing it again.
export async function sendMessage(
  actor: Actor, target: ChatTargetRef, clientMessageId: unknown, input: unknown,
): Promise<SendResult> {
  // Every attempt counts, also a repeated or refused one, because each of them costs database work.
  if (!takeSlot(`chat:${actor.id}`, chatSendLimit)) return 'rate-limited';
  let outcome: Rejection | Stored;
  try {
    outcome = await inTransaction(async (client) => target.kind === 'room'
      ? storeInRoom(client, actor, target.id, clientMessageId, input)
      : storeDirect(client, actor, target.accountId, clientMessageId, input));
  } catch (error) {
    if (error instanceof SendIdTaken) return 'invalid';
    throw error;
  }
  if (typeof outcome === 'string') return outcome;
  const { chat, message, isNew, participantIds } = outcome;
  if (isNew) {
    if (participantIds) {
      // A conversation never has other members than these two accounts.
      for (const accountId of participantIds) publishToAccount(accountId, 'chat:message', { chat, message, participantIds });
    } else {
      publishToRoom(chat.id, 'chat:message', { chat, message });
    }
  }
  return { message };
}

// Moderation: the message keeps its row, sender and time, but loses its content for good. Repeating it changes
// nothing. The rooms' readers learn of it after the update is committed.
export async function removeRoomMessage(
  actor: Actor, roomId: string, messageId: string,
): Promise<'removed' | 'not-found' | 'forbidden'> {
  const chat: ChatRef = { kind: 'room', id: roomId };
  const target = await loadChatTarget(chat);
  if (!target || !canAccessChat(actor, target, 'read')) return 'not-found';
  if (!canAccessChat(actor, target, 'moderate')) return 'forbidden';
  if (!isEntityId(messageId)) return 'not-found';
  const pool = getDatabasePool();
  // The room condition keeps messages of other rooms and of direct conversations out of reach.
  const removed = await pool.query(
    `UPDATE chat_messages SET body = NULL, removed_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND room_id = $2 AND removed_at IS NULL`,
    [messageId, roomId],
  );
  if (removed.rowCount) {
    publishToRoom(roomId, 'chat:removed', { chat, messageId });
    return 'removed';
  }
  const { rowCount } = await pool.query('SELECT 1 FROM chat_messages WHERE id = $1 AND room_id = $2', [messageId, roomId]);
  return rowCount ? 'removed' : 'not-found';
}
