// Loads what is unread for one account. PostgreSQL counts; this module holds the one condition for what is unread,
// the chat permissions decide which chats are asked about at all, domain/unread where reading stopped.
import 'server-only';
import { readUpTo, unreadCountCap, type ChatUnread, type ReadPosition, type Unread } from '@/domain/unread';
import { notifyingAnnouncementSql } from './announcement-access';
import { listReadableChats, type ChatRef, type ListedChat } from './chat/access';
import { listChats } from './chat/list';
import type { Language } from '@/domain/i18n/languages';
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

// The chats with something unread, with the number of messages up to the cap. The ORDER BY does not change the
// count; it lets PostgreSQL walk the chat's index from the read position instead of scanning every message.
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
           ORDER BY m.created_at, m.id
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
  const params: unknown[] = [actor.id, baselineAt];
  const notifying = notifyingAnnouncementSql(actor, 'n', params);
  const [chats, announcements] = await Promise.all([
    Promise.resolve(readableChats ?? listReadableChats(actor))
      .then((readable) => countUnread(actor.id, baselineAt, readable)),
    // A new announcement counts once, however often it is withdrawn and published again: it is as old as its
    // creation, and a read mark stays.
    getDatabasePool().query<{ id: string }>(
      `SELECT n.id::text AS id FROM announcements n
       WHERE ${notifying} AND n.created_at > $2::timestamptz
         AND NOT EXISTS (SELECT 1 FROM announcement_reads r WHERE r.announcement_id = n.id AND r.account_id = $1)
       ORDER BY n.created_at DESC, n.id DESC LIMIT ${unreadCountCap}`, params,
    ),
  ]);
  return { chats, announcements: announcements.rows.map((announcement) => announcement.id) };
}

// The counters of the chat list: per readable room and per partner of an own direct conversation. `readableChats`: for
// a caller that has just listed them.
export async function loadUnreadChats(actor: Actor, readableChats?: readonly ListedChat[]): Promise<ChatUnread[]> {
  const [baselineAt, readable] = await Promise.all([readBaseline(actor.id), readableChats ?? listReadableChats(actor)]);
  if (baselineAt === null) return [];
  const partners = new Map(readable.flatMap((chat) => chat.kind === 'direct' ? [[chat.id, chat.partnerId!] as const] : []));
  const chats = await countUnread(actor.id, baselineAt, readable);
  return chats.map(({ kind, id, count }): ChatUnread => kind === 'room'
    ? { kind, id, count }
    : { kind, accountId: partners.get(id)!, count });
}

// The most recently active chats with something unread, as the home page shows them.
export async function loadUnreadChatOverview(actor: Actor, language: Language, limit = 5) {
  const readable = await listReadableChats(actor);
  const [chats, unread] = await Promise.all([listChats(actor, language, readable), loadUnreadChats(actor, readable)]);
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
