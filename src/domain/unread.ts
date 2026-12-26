// Read positions and counters of one account. Which messages and announcements after them count as unread is a
// condition of the queries in server/unread.
import type { ChatTargetRef } from './chat-targets';
import { compareEntityIds } from './entity-id';

// A place in the order of a chat. createdAt is ISO 8601 in UTC with microseconds, so it sorts like the database.
export type ReadPosition = { createdAt: string; id: string };

export function comparePositions(a: ReadPosition, b: ReadPosition): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return compareEntityIds(a.id, b.id);
}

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

const isSameChat = (chat: ChatTargetRef, target: ChatTargetRef) => chat.kind === 'room'
  ? target.kind === 'room' && target.id === chat.id
  : target.kind === 'direct' && target.accountId === chat.accountId;

export function unreadCountOf(chats: readonly ChatUnread[], target: ChatTargetRef): number {
  return chats.find((chat) => isSameChat(chat, target))?.count ?? 0;
}

// The number at "Chat" in the sidebar: the sum of all counters in the chat list.
export const unreadTotal = (chats: readonly ChatUnread[]) => chats.reduce((sum, chat) => sum + chat.count, 0);

// The server counts no further than this, which is already shown as "99+".
export const unreadCountCap = 100;

export const unreadLabel = (count: number) => count >= unreadCountCap ? '99+' : String(count);

// A counter as the browser keeps it up to date. `counted`: up to where the server has counted, so a message that
// arrives while the counters load is not counted again. `newest`: the latest one counted in the browser.
export type CountedChat = ChatUnread & { counted?: ReadPosition; newest?: ReadPosition };

const later = (a: ReadPosition | undefined, b: ReadPosition | undefined) =>
  !a || (b && comparePositions(b, a) > 0) ? b : a;

const replace = (chats: CountedChat[], target: ChatTargetRef, next: CountedChat | null): CountedChat[] => {
  const others = chats.filter((chat) => !isSameChat(chat, target));
  return next ? [...others, next] : others;
};

// A received message has arrived in this chat. The order of the positions is not the order of the commits: a message
// stored slightly before `counted` but committed after the load is left out until the counters are loaded again.
export function countMessage(chats: CountedChat[], target: ChatTargetRef, position: ReadPosition): CountedChat[] {
  const chat = chats.find((entry) => isSameChat(entry, target));
  if (chat?.counted && comparePositions(position, chat.counted) <= 0) return chats;
  return replace(chats, target, {
    ...target, counted: chat?.counted, newest: later(chat?.newest, position),
    count: Math.min((chat?.count ?? 0) + 1, unreadCountCap),
  });
}

// The chat has been read up to `upTo`. `unread`: the received messages after it, if the caller has all of them.
// Without them only reading everything can be worked out; null: only the server knows what is left.
export function countRead(
  chats: CountedChat[], target: ChatTargetRef, upTo: ReadPosition, unread?: readonly ReadPosition[],
): CountedChat[] | null {
  const chat = chats.find((entry) => isSameChat(entry, target));
  if (unread && unread.length > 0) {
    const newest = unread.reduce<ReadPosition | undefined>(later, undefined);
    return replace(chats, target, { ...target, count: Math.min(unread.length, unreadCountCap), counted: newest, newest });
  }
  if (!chat) return chats;
  const latest = later(chat.counted, chat.newest);
  const everything = unread !== undefined
    || (chat.count < unreadCountCap && latest !== undefined && comparePositions(upTo, latest) >= 0);
  return everything ? replace(chats, target, null) : null;
}
