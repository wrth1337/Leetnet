// Loads what chatAccess() needs to decide on rooms and direct conversations.
import 'server-only';
import type pg from 'pg';
import { canAccessChat, chatAccess, readableSince, type ChatAccess, type ChatTarget } from '@/domain/chat-permissions';
import { isEntityId } from '@/domain/entity-id';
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

// A room with its name and what chatAccess() needs, or null; for the pages that show the room.
export async function loadNamedRoom(id: string): Promise<{ id: string; name: string; isSystem: boolean; target: ChatTarget } | null> {
  if (!isEntityId(id)) return null;
  const { rows: [room] } = await getDatabasePool().query<RoomRow>(`${selectRooms} WHERE r.id = $1`, [id]);
  return room ? { id: room.id, name: room.name, isSystem: room.isSystem, target: roomTarget(room) } : null;
}

export type ReadableChat = ChatRef & { access: Exclude<ChatAccess, 'none'> };

// A readable chat with the time since when the account may read it; null: always. `partnerId` is the other account
// of a direct conversation.
export type ListedChat = ReadableChat & { since: string | null; partnerId?: string };

// The chats among these that the account may read, with what it may do there.
const readableAmong = (chats: (ChatRef & { target: ChatTarget })[], actor: ChatActor) =>
  chats.flatMap(({ kind, id, target }) => {
    const access = chatAccess(actor, target);
    return access === 'none' ? [] : [{ kind, id, access, target }];
  });

// The account's groups with the time it joined each, which readableSince() goes by. A group it has left since its
// session was read is dropped: without a join time it would look as if it had always been there.
async function withJoinTimes(actor: ChatActor): Promise<ChatActor> {
  const { rows } = await getDatabasePool().query<{ groupId: string; joinedAt: string }>(
    `SELECT group_id::text AS "groupId", ${utcTimestamp('joined_at')} AS "joinedAt"
     FROM group_memberships WHERE account_id = $1`, [actor.id],
  );
  const joined = new Map(rows.map((row) => [row.groupId, row.joinedAt]));
  const groups = actor.groups.flatMap((group) => {
    const joinedAt = joined.get(String(group.id));
    return joinedAt === undefined ? [] : [{ ...group, joinedAt }];
  });
  return { ...actor, groups };
}

// Since when the account may read this chat; undefined: its memberships no longer let it in.
export async function loadReadableSince(actor: ChatActor, target: ChatTarget): Promise<string | null | undefined> {
  const member = await withJoinTimes(actor);
  return chatAccess(member, target) === 'none' ? undefined : readableSince(member, target);
}

// Loads all rooms once. The returned function then lists, without further queries, those an account may read.
export async function loadReadableRooms() {
  const { rows } = await getDatabasePool().query<RoomRow>(selectRooms);
  const rooms = rows.map((room) => ({ kind: 'room' as const, id: room.id, target: roomTarget(room) }));
  return (actor: ChatActor): ReadableChat[] =>
    readableAmong(rooms, actor).map(({ kind, id, access }) => ({ kind, id, access }));
}

// Every chat the account may read, with what it may do there and since when.
export async function listReadableChats(actor: ChatActor): Promise<ListedChat[]> {
  const pool = getDatabasePool();
  const [member, rooms, conversations] = await Promise.all([
    withJoinTimes(actor),
    pool.query<RoomRow>(selectRooms),
    pool.query<ConversationRow>(`${selectConversations} WHERE first_account_id = $1 OR second_account_id = $1`, [actor.id]),
  ]);
  const chats = [
    ...rooms.rows.map((row) => ({ kind: 'room' as const, id: row.id, target: roomTarget(row) })),
    ...conversations.rows.map((row) => ({ kind: 'direct' as const, id: row.id, target: directTarget(row) })),
  ];
  return readableAmong(chats, member).map(({ kind, id, access, target }) => ({
    kind, id, access, since: readableSince(member, target),
    ...(target.kind === 'direct' ? { partnerId: target.participantIds.map(String).find((accountId) => accountId !== String(actor.id)) } : {}),
  }));
}
