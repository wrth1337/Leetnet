// Loads what is unread for one account. PostgreSQL counts; this module holds the one condition for what is unread,
// the chat permissions decide which chats are asked about at all, domain/unread where reading stopped.
import 'server-only';
import { readUpTo, unreadCountCap, type CountedChat, type ReadPosition, type Unread } from '@/domain/unread';
import { listReadableChats, type ChatRef, type ListedChat } from './chat/access';
import { listChats } from './chat/list';
import type { Language } from '@/domain/i18n/languages';
import { unreadEntries } from '@/domain/chat-list';
import { getDatabasePool, utcTimestamp } from './database';

// `readBaselineAt` comes with the session: nothing from before it counts as unread.
type Actor = Parameters<typeof listReadableChats>[0] & { id: string; readBaselineAt: string };

const chatColumn = (kind: ChatRef['kind']) => kind === 'room' ? 'room_id' : 'conversation_id';

// A message `m` of a readable chat is unread if it was received, still has its content and lies after the
// position the chat counts as read to. The arguments are SQL expressions.
export const unreadMessage = (accountId: string, upToCreatedAt: string, upToId: string) =>
  `m.sender_id <> ${accountId} AND m.removed_at IS NULL AND (m.created_at, m.id) > (${upToCreatedAt}, ${upToId})`;

// An announcement `n` that notifies the account is new to it if it was created after the baseline, however often it
// is withdrawn and published again, and it was not marked read. The arguments are SQL parameters.
export const newAnnouncementSql = (accountParam: string, baselineParam: string) =>
  `n.created_at > ${baselineParam}::timestamptz
   AND NOT EXISTS (SELECT 1 FROM announcement_reads r WHERE r.announcement_id = n.id AND r.account_id = ${accountParam})`;

// The chats with something unread, with the number of messages up to the cap, in one statement for rooms and
// direct conversations. The ORDER BY does not change the count; it lets PostgreSQL walk the chat's index from the
// read position instead of scanning every message. `counted`: the last message of the number.
export async function countUnread(actor: Pick<Actor, 'id' | 'readBaselineAt'>, readable: readonly ListedChat[]):
Promise<(Unread['chats'][number] & { counted: ReadPosition })[]> {
  const params: unknown[] = [actor.id];
  const counting = (kind: ChatRef['kind']) => {
    const upTo = readable.filter((chat) => chat.kind === kind)
      .map((chat) => ({ chatId: chat.id, ...readUpTo(actor.readBaselineAt, chat.since, chat.position) }));
    const first = params.push(upTo.map((chat) => chat.chatId), upTo.map((chat) => chat.createdAt), upTo.map((chat) => chat.id)) - 2;
    return `SELECT '${kind}' AS kind, c.chat_id::text AS id, backlog.count,
        ${utcTimestamp('backlog.created_at')} AS "createdAt", backlog.message_id::text AS "messageId"
      FROM unnest($${first}::bigint[], $${first + 1}::timestamptz[], $${first + 2}::bigint[]) AS c(chat_id, created_at, message_id)
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS count, max(capped.created_at) AS created_at,
               (array_agg(capped.id ORDER BY capped.created_at DESC, capped.id DESC))[1] AS message_id
        FROM (
          SELECT m.created_at, m.id FROM chat_messages m
          WHERE m.${chatColumn(kind)} = c.chat_id AND ${unreadMessage('$1', 'c.created_at', 'c.message_id')}
          ORDER BY m.created_at, m.id
          LIMIT ${unreadCountCap}
        ) AS capped
      ) AS backlog
      WHERE backlog.count > 0`;
  };
  const sql = `${counting('room')} UNION ALL ${counting('direct')}`;
  if (readable.length === 0) return [];
  const { rows } = await getDatabasePool().query<Unread['chats'][number] & { createdAt: string; messageId: string }>(sql, params);
  return rows.map(({ createdAt, messageId, ...chat }) => ({ ...chat, counted: { createdAt, id: messageId } }));
}

// The counters of the chat list: per readable room and per partner of an own direct conversation. `readableChats`: for
// a caller that has just listed them.
export async function loadUnreadChats(actor: Actor, readableChats?: readonly ListedChat[]): Promise<CountedChat[]> {
  const readable = readableChats ?? await listReadableChats(actor);
  const partners = new Map(readable.flatMap((chat) => chat.kind === 'direct' ? [[chat.id, chat.partnerId] as const] : []));
  const chats = await countUnread(actor, readable);
  return chats.map(({ kind, id, count, counted }): CountedChat => kind === 'room'
    ? { kind, id, count, counted }
    : { kind, accountId: partners.get(id)!, count, counted });
}

// The most recently active chats with something unread, as the home page shows them.
export async function loadUnreadChatOverview(actor: Actor, language: Language, limit = 5) {
  const readable = await listReadableChats(actor);
  const [chats, unread] = await Promise.all([listChats(actor, language, readable), loadUnreadChats(actor, readable)]);
  return unreadEntries(chats, unread, limit);
}

// Where an opened conversation marks the new messages: the oldest unread one among the `limit` newest messages of
// a readable chat, and how many messages lie from it to the newest one. null: nothing is unread there.
export async function loadFirstUnread(
  actor: Pick<Actor, 'id' | 'readBaselineAt'>, chat: ChatRef & { since: string | null }, limit: number,
) {
  const upTo = readUpTo(actor.readBaselineAt, chat.since, await readPosition(actor.id, chat));
  const { rows: [first] } = await getDatabasePool().query<{ id: string; fromHere: number }>(
    `WITH newest AS (
       SELECT id, sender_id, removed_at, created_at FROM chat_messages
       WHERE ${chatColumn(chat.kind)} = $1 ORDER BY created_at DESC, id DESC LIMIT $2
     ), first_unread AS (
       SELECT m.id, m.created_at FROM newest m
       WHERE ${unreadMessage('$3', '$4::timestamptz', '$5::bigint')} ORDER BY m.created_at, m.id LIMIT 1
     )
     SELECT f.id::text AS id,
            (SELECT count(*)::int FROM newest n WHERE (n.created_at, n.id) >= (f.created_at, f.id)) AS "fromHere"
     FROM first_unread f`,
    [chat.id, limit, actor.id, upTo.createdAt, upTo.id],
  );
  return first ?? null;
}

async function readPosition(accountId: string, chat: ChatRef): Promise<ReadPosition | null> {
  const { rows: [state] } = await getDatabasePool().query<ReadPosition>(
    `SELECT ${utcTimestamp('last_read_created_at')} AS "createdAt", last_read_message_id::text AS id
     FROM chat_read_states WHERE account_id = $1 AND ${chatColumn(chat.kind)} = $2`, [accountId, chat.id],
  );
  return state ?? null;
}
