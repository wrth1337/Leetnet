// Loads what chatAccess() needs to decide on rooms and direct conversations.
import 'server-only';
import type pg from 'pg';
import { canAccessChat, chatAccess, readableSince, type ChatAccess, type ChatTarget } from '@/domain/chat-permissions';
import { isEntityId } from '@/domain/entity-id';
import type { ReadPosition } from '@/domain/unread';
import { getDatabasePool, utcTimestamp } from '../database';

type ChatActor = NonNullable<Parameters<typeof canAccessChat>[0]>;

// A stored chat: a room or a direct conversation, named by its id.
export type ChatRef = { kind: 'room' | 'direct'; id: string };

// A live connection or request is only ever served for an active account; readSession rejects all others.
export const chatActor = <Account extends Omit<ChatActor, 'active'>>(account: Account) => ({ ...account, active: true });

type RoomRow = { id: string; name: string; isSystem: boolean; grants: { groupId: string; access: 'read' | 'write'; grantedAt: string }[] };

const selectRooms = `
  SELECT r.id::text AS id, r.name, r.is_system AS "isSystem",
         COALESCE((
           SELECT json_agg(json_build_object('groupId', g.group_id::text, 'access', g.access,
             'grantedAt', ${utcTimestamp('g.granted_at')}))
           FROM chat_room_grants g WHERE g.room_id = r.id
         ), '[]') AS grants
  FROM chat_rooms r`;

type ConversationRow = { id: string; first: string; second: string };

const selectConversations = `
  SELECT id::text AS id, first_account_id::text AS first, second_account_id::text AS second
  FROM direct_conversations`;

const roomTarget = ({ isSystem, grants }: Pick<RoomRow, 'isSystem' | 'grants'>): ChatTarget => ({ kind: 'room', isSystem, grants });
const directTarget = ({ first, second }: ConversationRow): ChatTarget => ({ kind: 'direct', participantIds: [first, second] });

// `db` lets a use case read the grants inside its own transaction.
export async function loadChatTarget(
  { kind, id }: ChatRef, db: Pick<pg.Pool, 'query'> = getDatabasePool(),
): Promise<ChatTarget | null> {
  if (!isEntityId(id)) return null;
  if (kind === 'room') {
    const { rows: [room] } = await db.query<RoomRow>(`${selectRooms} WHERE r.id = $1`, [id]);
    return room ? roomTarget(room) : null;
  }
  const { rows: [conversation] } = await db
    .query<ConversationRow>(`${selectConversations} WHERE id = $1`, [id]);
  return conversation ? directTarget(conversation) : null;
}

// A room with its name and what chatAccess() needs, or null; for the pages that show the room.
export async function loadNamedRoom(id: string): Promise<{ id: string; name: string; isSystem: boolean; target: ChatTarget } | null> {
  if (!isEntityId(id)) return null;
  const { rows: [room] } = await getDatabasePool().query<RoomRow>(`${selectRooms} WHERE r.id = $1`, [id]);
  return room ? { id: room.id, name: room.name, isSystem: room.isSystem, target: roomTarget(room) } : null;
}

export type ReadableChat = ChatRef & { access: Exclude<ChatAccess, 'none'> };

// A readable chat with the time since when the account may read it; null: always. `partnerId` is the other account
// of a direct conversation.
export type ListedChat = ReadableChat & { since: string | null; position: ReadPosition | null; partnerId?: string };

// The chats among these that the account may read, with what it may do there.
const readableAmong = <Chat extends ChatRef & { target: ChatTarget }>(chats: Chat[], actor: ChatActor) =>
  chats.flatMap((chat) => {
    const access = chatAccess(actor, chat.target);
    return access === 'none' ? [] : [{ ...chat, access }];
  });

// Loads all rooms once. The returned function then lists, without further queries, those an account may read.
export async function loadReadableRooms() {
  const { rows } = await getDatabasePool().query<RoomRow>(selectRooms);
  const rooms = rows.map((room) => ({ kind: 'room' as const, id: room.id, target: roomTarget(room) }));
  return (actor: ChatActor): ReadableChat[] =>
    readableAmong(rooms, actor).map(({ kind, id, access }) => ({ kind, id, access }));
}

type ListedRow = {
  kind: 'room' | 'direct'; id: string; isSystem: boolean; first: string | null; second: string | null;
  grants: RoomRow['grants']; position: ReadPosition | null;
};

// Where the read state `s` stopped, as JSON; null: nothing was read there yet.
const readPositionSql = (state: string) => `CASE WHEN ${state}.account_id IS NULL THEN NULL
  ELSE json_build_object('createdAt', ${utcTimestamp(`${state}.last_read_created_at`)}, 'id', ${state}.last_read_message_id::text) END`;

// Every chat the account may read, with what it may do there, since when, and where its reading stopped. One query
// for rooms and own conversations alike; the chat permissions decide which of its rows are listed.
export async function listReadableChats(actor: ChatActor): Promise<ListedChat[]> {
  const { rows } = await getDatabasePool().query<ListedRow>(
    `SELECT 'room' AS kind, r.id::text AS id, r.is_system AS "isSystem", NULL AS first, NULL AS second,
            COALESCE((
              SELECT json_agg(json_build_object('groupId', g.group_id::text, 'access', g.access,
                'grantedAt', ${utcTimestamp('g.granted_at')}))
              FROM chat_room_grants g WHERE g.room_id = r.id
            ), '[]') AS grants,
            ${readPositionSql('s')} AS position
     FROM chat_rooms r
     LEFT JOIN chat_read_states s ON s.account_id = $1 AND s.room_id = r.id
     UNION ALL
     SELECT 'direct', c.id::text, false, c.first_account_id::text, c.second_account_id::text, '[]'::json,
            ${readPositionSql('s')}
     FROM direct_conversations c
     LEFT JOIN chat_read_states s ON s.account_id = $1 AND s.conversation_id = c.id
     WHERE c.first_account_id = $1 OR c.second_account_id = $1`,
    [actor.id],
  );
  const chats = rows.map((row) => ({
    kind: row.kind, id: row.id, position: row.position,
    target: row.kind === 'room' ? roomTarget(row) : directTarget({ id: row.id, first: row.first!, second: row.second! }),
  }));
  return readableAmong(chats, actor).map(({ kind, id, access, target, position }) => ({
    kind, id, access, since: readableSince(actor, target), position,
    ...(target.kind === 'direct' ? { partnerId: target.participantIds.map(String).find((accountId) => accountId !== String(actor.id)) } : {}),
  }));
}
