// The chat list of one account: readable rooms and own 1:1 conversations with their last message.
import 'server-only';
import type { Language } from '@/domain/i18n/languages';
import { roomLabel } from '@/domain/room-name';
import { sortChats, type ChatListEntry, type ChatPreview } from '@/domain/chat-list';
import { getDatabasePool, utcTimestamp } from '../database';
import { listReadableChats, type ListedChat } from './access';
import { personColumns, toPerson, type PersonRow } from './direct';

// The list shows one line, so the rest of a long message stays on the server.
const previewLength = 200;

// The newest message of one chat, as JSON; `condition` ties it to the outer row.
const latestMessage = (condition: string) => `
  SELECT json_build_object(
    'id', m.id::text, 'senderId', m.sender_id::text, 'senderNickname', s.nickname,
    'body', left(m.body, ${previewLength}), 'createdAt', ${utcTimestamp('m.created_at')}
  ) AS "lastMessage"
  FROM chat_messages m JOIN accounts s ON s.id = m.sender_id
  WHERE ${condition}
  ORDER BY m.created_at DESC, m.id DESC LIMIT 1`;

type RoomRow = {
  id: string; name: string; isSystem: boolean; createdAt: string; lastMessage: ChatPreview | null; favorite: boolean;
};
type ConversationRow = PersonRow & { lastMessage: ChatPreview; favorite: boolean };

// Whether the account $2 marked the chat of the outer row. A favorite of a room that is no longer readable
// stays stored but is not listed, because only readable chats are.
const isFavorite = (condition: string) =>
  `EXISTS (SELECT 1 FROM chat_favorites f WHERE f.account_id = $2 AND ${condition}) AS favorite`;

// The system room appears under the name of the language.
// `readableChats`: for a caller that has just listed them.
export async function listChats(
  actor: Parameters<typeof listReadableChats>[0], language: Language, readableChats?: readonly ListedChat[],
): Promise<ChatListEntry[]> {
  // Which chats appear is decided by the chat permissions alone.
  const readable = readableChats ?? await listReadableChats(actor);
  const idsOf = (kind: 'room' | 'direct') => readable.filter((chat) => chat.kind === kind).map((chat) => chat.id);
  const roomAccess = new Map(readable.filter((chat) => chat.kind === 'room').map((chat) => [chat.id, chat.access]));
  // Rooms and conversations in one statement; each row carries its fields as JSON.
  const { rows } = await getDatabasePool().query<{ kind: 'room' | 'direct'; data: RoomRow | ConversationRow }>(
    `SELECT 'room' AS kind, to_json(x) AS data FROM (
       SELECT r.id::text AS id, r.name, r.is_system AS "isSystem", ${utcTimestamp('r.created_at')} AS "createdAt",
              latest."lastMessage", ${isFavorite('f.room_id = r.id')}
       FROM chat_rooms r
       LEFT JOIN LATERAL (${latestMessage('m.room_id = r.id')}) latest ON true
       WHERE r.id = ANY($1::bigint[])
     ) x
     UNION ALL
     SELECT 'direct', to_json(x) FROM (
       SELECT ${personColumns}, latest."lastMessage", ${isFavorite('f.conversation_id = c.id')}
       FROM direct_conversations c
       JOIN accounts a ON a.id = CASE WHEN c.first_account_id = $2 THEN c.second_account_id ELSE c.first_account_id END
       CROSS JOIN LATERAL (${latestMessage('m.conversation_id = c.id')}) latest
       WHERE c.id = ANY($3::bigint[])
     ) x`,
    [idsOf('room'), actor.id, idsOf('direct')],
  );
  const rooms = { rows: rows.filter((row) => row.kind === 'room').map((row) => row.data as RoomRow) };
  const conversations = { rows: rows.filter((row) => row.kind === 'direct').map((row) => row.data as ConversationRow) };
  return sortChats([
    ...rooms.rows.map((room): ChatListEntry => ({ kind: 'room', ...room, name: roomLabel(language, room), access: roomAccess.get(room.id)! })),
    ...conversations.rows.map((row): ChatListEntry => ({
      kind: 'direct', partner: toPerson(row), lastMessage: row.lastMessage, favorite: row.favorite,
    })),
  ]);
}
