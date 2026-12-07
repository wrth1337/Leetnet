// Loads what is unread for one account. PostgreSQL counts; this module holds the one condition for what is unread,
// the chat permissions decide which chats are asked about at all, domain/unread where reading stopped.
import 'server-only';
import { readUpTo, unreadCountCap, type ChatUnread, type ReadPosition, type Unread } from '@/domain/unread';
import { listReadableChats, type ChatRef, type ListedChat } from './chat/access';
import { listChats } from './chat/list';
import { unreadEntries } from '@/domain/chat-list';
import { getDatabasePool, utcTimestamp } from './database';

type Actor = Parameters<typeof listReadableChats>[0] & { id: string };
type ReadStateRow = ReadPosition & { kind: ChatRef['kind']; chatId: string };

const chatKey = (kind: ChatRef['kind'], id: string) => `${kind}:${id}`;
const chatColumn = (kind: ChatRef['kind']) => kind === 'room' ? 'room_id' : 'conversation_id';

// A message `m` of a readable chat is unread if it was received, still has its content and lies after the
// position the chat counts as read to. The arguments are SQL expressions.
const unreadMessage = (accountId: string, upToCreatedAt: string, upToId: string) =>
  `m.sender_id <> ${accountId} AND m.removed_at IS NULL AND (m.created_at, m.id) > (${upToCreatedAt}, ${upToId})`;

// An announcement notifies this account at all: it is published and by somebody else. The columns are those of
// announcements; `accountId` is an SQL expression.
export const notifyingAnnouncement = (accountId: string) => `withdrawn_at IS NULL AND author_id <> ${accountId}`;

async function readBaseline(accountId: string): Promise<string | null> {
  const { rows: [account] } = await getDatabasePool().query<{ baselineAt: string }>(
    `SELECT ${utcTimestamp('read_baseline_at')} AS "baselineAt" FROM accounts WHERE id = $1`, [accountId],
  );
  return account?.baselineAt ?? null;
}

// These chats with the position they count as read to.
async function withReadPositions(accountId: string, baselineAt: string, readable: readonly ListedChat[]) {
  const states = await getDatabasePool().query<ReadStateRow>(
    `SELECT CASE WHEN room_id IS NULL THEN 'direct' ELSE 'room' END AS kind,
            COALESCE(room_id, conversation_id)::text AS "chatId",
            ${utcTimestamp('last_read_created_at')} AS "createdAt", last_read_message_id::text AS id
     FROM chat_read_states WHERE account_id = $1`, [accountId],
  );
  const positions = new Map(states.rows.map(({ kind, chatId, createdAt, id }) => [chatKey(kind, chatId), { createdAt, id }]));
  return readable.map((chat) => ({
    ...chat, upTo: readUpTo(baselineAt, chat.since, positions.get(chatKey(chat.kind, chat.id)) ?? null),
  }));
}

// The chats with something unread, with the number of messages up to the cap.
async function countUnread(
  accountId: string, baselineAt: string, readable: readonly ListedChat[],
): Promise<Unread['chats']> {
  const chats = await withReadPositions(accountId, baselineAt, readable);
  const counted = await Promise.all((['room', 'direct'] as const).map(async (kind) => {
    const ofKind = chats.filter((chat) => chat.kind === kind);
    if (ofKind.length === 0) return [];
    const { rows } = await getDatabasePool().query<{ id: string; count: number }>(
      `SELECT c.chat_id::text AS id, backlog.count
       FROM unnest($1::bigint[], $2::timestamptz[], $3::bigint[]) AS c(chat_id, created_at, message_id)
       CROSS JOIN LATERAL (
         SELECT count(*)::int AS count FROM (
           SELECT 1 FROM chat_messages m
           WHERE m.${chatColumn(kind)} = c.chat_id AND ${unreadMessage('$4', 'c.created_at', 'c.message_id')}
           LIMIT ${unreadCountCap}
         ) AS capped
       ) AS backlog
       WHERE backlog.count > 0`,
      [ofKind.map((chat) => chat.id), ofKind.map((chat) => chat.upTo.createdAt), ofKind.map((chat) => chat.upTo.id), accountId],
    );
    return rows.map(({ id, count }) => ({ kind, id, count }));
  }));
  return counted.flat();
}

// Everything unread for the acting account, and nothing of anybody else: chats it may read now, with the number of
// unread messages, and the announcements that are new to it. `readableChats`: for a caller that has just listed them.
export async function loadUnread(actor: Actor, readableChats?: readonly ListedChat[]): Promise<Unread> {
  const baselineAt = await readBaseline(actor.id);
  if (baselineAt === null || !actor.active) return { chats: [], announcements: [] };
  const [chats, announcements] = await Promise.all([
    Promise.resolve(readableChats ?? listReadableChats(actor))
      .then((readable) => countUnread(actor.id, baselineAt, readable)),
    // A new announcement counts once, however often it is withdrawn and published again: it is as old as its
    // creation, and a read mark stays.
    getDatabasePool().query<{ id: string }>(
      `SELECT n.id::text AS id FROM announcements n
       WHERE ${notifyingAnnouncement('$1')} AND n.created_at > $2::timestamptz
         AND NOT EXISTS (SELECT 1 FROM announcement_reads r WHERE r.announcement_id = n.id AND r.account_id = $1)
       ORDER BY n.created_at DESC, n.id DESC LIMIT ${unreadCountCap}`, [actor.id, baselineAt],
    ),
  ]);
  return { chats, announcements: announcements.rows.map((announcement) => announcement.id) };
}

// The counters of the chat list: per readable room and per partner of an own direct conversation.
export async function loadUnreadChats(actor: Actor): Promise<ChatUnread[]> {
  const baselineAt = await readBaseline(actor.id);
  if (baselineAt === null) return [];
  const chats = await countUnread(actor.id, baselineAt, await listReadableChats(actor));
  const { rows } = await getDatabasePool().query<{ id: string; partnerId: string }>(
    `SELECT id::text AS id,
            (CASE WHEN first_account_id = $2 THEN second_account_id ELSE first_account_id END)::text AS "partnerId"
     FROM direct_conversations WHERE id = ANY($1::bigint[])`,
    [chats.filter((chat) => chat.kind === 'direct').map((chat) => chat.id), actor.id],
  );
  const partners = new Map(rows.map((row) => [row.id, row.partnerId]));
  return chats.map(({ kind, id, count }): ChatUnread => kind === 'room'
    ? { kind, id, count }
    : { kind, accountId: partners.get(id)!, count });
}

// The most recently active chats with something unread, as the home page shows them.
export async function loadUnreadChatOverview(actor: Actor, limit = 5) {
  const [chats, unread] = await Promise.all([listChats(actor), loadUnreadChats(actor)]);
  return unreadEntries(chats, unread, limit);
}

// Where an opened conversation marks the new messages: the oldest unread one among the `limit` newest messages of
// a readable chat, and how many messages lie from it to the newest one. null: nothing is unread there.
export async function loadFirstUnread(actor: Actor, chat: ListedChat, limit: number) {
  const baselineAt = await readBaseline(actor.id);
  if (baselineAt === null) return null;
  const [positioned] = await withReadPositions(actor.id, baselineAt, [chat]);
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
    [chat.id, limit, actor.id, positioned!.upTo.createdAt, positioned!.upTo.id],
  );
  return first ?? null;
}
