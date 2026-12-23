// Rules for chat messages and for merging history with live delivery. Shared by server and browser.
import { compareEntityIds } from './entity-id';
import type { Mention } from './mentions';
import type { MessageReaction } from './reactions';
import { characterCount, cleanText } from './text';
import { calendarDayKey } from './time-format';

export const maximumMessageLength = 2000;
// From this length on the composer shows how many characters are used.
export const messageCounterFrom = 1800;
export const messagePageSize = 20;
// Messages of one sender that are at most this far apart are shown as one group.
const groupGapMs = 5 * 60 * 1000;

// The most messages one request returns. After a lost connection the client asks for everything from its oldest
// loaded message on; if the reader paged far back, more than this may be due even after a short gap. The client
// then starts over with the newest page, and the older pages have to be loaded again.
// The newest page reaches back to the first unread message at most this far.
export const messageSyncLimit = 200;

// How many messages an open chat keeps while its reader is at the end of it. Older ones leave the page, so a chat
// that stays open all day does not grow without bound; scrolling up loads them again.
export const historyLimit = 200;

// Read messages above the first unread one, when the newest page reaches back to it.
const messagesBeforeUnread = 5;

// How many messages the newest page holds: at least a page, and enough to reach the first unread message.
// `fromHere` counts that message and all newer ones.
export function newestPageSize(fromHere: number): number {
  return Math.min(Math.max(messagePageSize, fromHere + messagesBeforeUnread), messageSyncLimit);
}

export type ChatMessage = {
  id: string;
  clientMessageId: string;
  sender: { id: string; nickname: string; initials: string; isAdmin: boolean };
  // null: removed by moderation.
  body: string | null;
  // ISO 8601 in UTC with microseconds, so it sorts like the database sorts.
  createdAt: string;
  // The accounts the text mentions, with their current nicknames. Empty for a removed message and in direct chats.
  mentions: Mention[];
  // Who reacted with which emoji. Empty for a removed message.
  reactions: MessageReaction[];
};

export function normalizeMessage(input: unknown): string | null {
  if (typeof input !== 'string' || input.includes('\0')) return null;
  const text = cleanText(input);
  const length = characterCount(text);
  return length >= 1 && length <= maximumMessageLength ? text : null;
}

export function isMessageTooLong(input: unknown): boolean {
  return typeof input === 'string' && characterCount(cleanText(input)) > maximumMessageLength;
}

// Why the server refused to store a message.
export type SendRejection = 'not-found' | 'forbidden' | 'invalid' | 'too-long' | 'rate-limited' | 'feature-off';

export function isClientMessageId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

export function compareMessages(a: ChatMessage, b: ChatMessage): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return compareEntityIds(a.id, b.id);
}

// History pages, live delivery and send confirmations may overlap; each message appears once, in server order.
export function mergeMessages(current: readonly ChatMessage[], incoming: readonly ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort(compareMessages);
}

// `upToDate`: the page reaches the newest message of the chat. If so, merging it closes the gap: removals
// replace the content and missed messages are added, each once.
export type SyncPage = { messages: ChatMessage[]; upToDate: boolean };

export function restartHistory(current: readonly ChatMessage[], newest: readonly ChatMessage[]): ChatMessage[] {
  const last = newest.at(-1);
  return mergeMessages(newest, last ? current.filter((message) => compareMessages(message, last) > 0) : current);
}

// Removal is final, so it also applies to a copy that was loaded before it, whatever arrives first.
export function applyRemovals(messages: readonly ChatMessage[], removed: ReadonlySet<string>): ChatMessage[] {
  return messages.map((message) => removed.has(message.id) ? { ...message, body: null } : message);
}

// Own messages that are not confirmed yet, without those that arrived with their send id.
export function stillPending<Pending extends { clientMessageId: string }>(
  pending: readonly Pending[], messages: readonly ChatMessage[], ownId: string,
): Pending[] {
  const arrived = new Set(messages.filter((message) => message.sender.id === ownId).map((message) => message.clientMessageId));
  return pending.filter((entry) => !arrived.has(entry.clientMessageId));
}

export type GroupedMessage = {
  message: ChatMessage;
  // Day heading shown before this message.
  day: string | null;
  // First message of a group: gets the sender's name.
  startsGroup: boolean;
};

export function groupMessages(messages: readonly ChatMessage[]): GroupedMessage[] {
  let previous: { message: ChatMessage; day: string } | undefined;
  return messages.map((message) => {
    const day = calendarDayKey(new Date(message.createdAt));
    const newDay = previous?.day !== day;
    const startsGroup = newDay || previous!.message.sender.id !== message.sender.id
      || Date.parse(message.createdAt) - Date.parse(previous!.message.createdAt) > groupGapMs;
    previous = { message, day };
    return { message, day: newDay ? day : null, startsGroup };
  });
}
