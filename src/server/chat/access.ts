// Loads what chatAccess() needs to decide on rooms and direct conversations.
import 'server-only';
import type pg from 'pg';
import { canAccessChat, chatAccess, type ChatAccess, type ChatTarget } from '@/domain/chat-permissions';
import { isEntityId } from '@/domain/entity-id';
import { getDatabasePool } from '../database';

type ChatActor = NonNullable<Parameters<typeof canAccessChat>[0]>;

// A stored chat: a room or a direct conversation, named by its id.
export type ChatRef = { kind: 'room' | 'direct'; id: string };

// A live connection or request is only ever served for an active account; readSession rejects all others.
export const chatActor = <Account extends Omit<ChatActor, 'active'>>(account: Account) => ({ ...account, active: true });

type RoomRow = { id: string; isSystem: boolean; grants: { groupId: string; access: 'read' | 'write' }[] };

const selectRooms = `
  SELECT r.id::text AS id, r.is_system AS "isSystem",
         COALESCE((
           SELECT json_agg(json_build_object('groupId', g.group_id::text, 'access', g.access))
           FROM chat_room_grants g WHERE g.room_id = r.id
         ), '[]') AS grants
  FROM chat_rooms r`;

type ConversationRow = { id: string; first: string; second: string };

const selectConversations = `
  SELECT id::text AS id, first_account_id::text AS first, second_account_id::text AS second
  FROM direct_conversations`;

const roomTarget = ({ isSystem, grants }: RoomRow): ChatTarget => ({ kind: 'room', isSystem, grants });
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

export type ReadableChat = ChatRef & { access: Exclude<ChatAccess, 'none'> };

// The chats among these that the account may read, with what it may do there.
const readableAmong = (chats: (ChatRef & { target: ChatTarget })[], actor: ChatActor): ReadableChat[] =>
  chats.flatMap(({ kind, id, target }) => {
    const access = chatAccess(actor, target);
    return access === 'none' ? [] : [{ kind, id, access }];
  });

// Loads all rooms once. The returned function then lists, without further queries, those an account may read.
export async function loadReadableRooms() {
  const { rows } = await getDatabasePool().query<RoomRow>(selectRooms);
  const rooms = rows.map((room) => ({ kind: 'room' as const, id: room.id, target: roomTarget(room) }));
  return (actor: ChatActor) => readableAmong(rooms, actor);
}

// Every chat the account may read, with what it may do there.
export async function listReadableChats(actor: ChatActor): Promise<ReadableChat[]> {
  const [readableRooms, conversations] = await Promise.all([
    loadReadableRooms(),
    getDatabasePool().query<ConversationRow>(
      `${selectConversations} WHERE first_account_id = $1 OR second_account_id = $1`, [actor.id],
    ),
  ]);
  const direct = conversations.rows.map((row) => ({ kind: 'direct' as const, id: row.id, target: directTarget(row) }));
  return [...readableRooms(actor), ...readableAmong(direct, actor)];
}
