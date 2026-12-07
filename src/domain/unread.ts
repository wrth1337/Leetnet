// Read positions and counters of one account. Which messages and announcements after them count as unread is a
// condition of the queries in server/unread.
import type { ChatTargetRef } from './chat-targets';

// A place in the order of a chat. createdAt is ISO 8601 in UTC with microseconds, so it sorts like the database.
export type ReadPosition = { createdAt: string; id: string };

// No message id is greater, so a position with it lies after everything created at that time.
const afterEveryId = '9223372036854775807';

// Up to where a chat counts as read: the latest of the account's baseline, the time since it may read the chat
// (null: always) and what it has read there.
export function readUpTo(baselineAt: string, readableSince: string | null, position: ReadPosition | null): ReadPosition {
  const start = readableSince !== null && readableSince > baselineAt ? readableSince : baselineAt;
  return position && position.createdAt > start ? position : { createdAt: start, id: afterEveryId };
}

export type Unread = {
  // Only chats with something unread, each once.
  chats: { kind: 'room' | 'direct'; id: string; count: number }[];
  // Ids of the new announcements.
  announcements: string[];
};

// The number on the bell: one entry per conversation with something unread and per new announcement.
// Room messages only show at their room in the chat list.
export function bellCount({ chats, announcements }: Unread): number {
  return chats.filter((chat) => chat.kind === 'direct').length + announcements.length;
}

// The unread messages of one chat as the chat list names it: a direct conversation by its partner.
export type ChatUnread = ChatTargetRef & { count: number };

export function unreadCountOf(chats: readonly ChatUnread[], target: ChatTargetRef): number {
  const found = chats.find((chat) => chat.kind === 'room'
    ? target.kind === 'room' && target.id === chat.id
    : target.kind === 'direct' && target.accountId === chat.accountId);
  return found?.count ?? 0;
}

// The number at "Chat" in the sidebar: the sum of all counters in the chat list.
export const unreadTotal = (chats: readonly ChatUnread[]) => chats.reduce((sum, chat) => sum + chat.count, 0);

// The server counts no further than this, which is already shown as "99+".
export const unreadCountCap = 100;

export const unreadLabel = (count: number) => count >= unreadCountCap ? '99+' : String(count);
