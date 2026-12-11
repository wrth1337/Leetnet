// Rules for the chat list: order, favorites, search, preview and live updates. Shared by server and browser.
import type { ChatMessage } from './chat-messages';
import type { Language } from './i18n/languages';
import { textsFor } from './i18n/texts';
import type { ChatPerson, ChatTargetRef } from './chat-targets';
import { compareEntityIds } from './entity-id';
import { matchesName } from './participant-search';
import { unreadCountOf, type ChatUnread } from './unread';

export type ChatPreview = {
  id: string;
  senderId: string;
  senderNickname: string;
  // null: removed by moderation.
  body: string | null;
  // Same format as ChatMessage.createdAt.
  createdAt: string;
};

// `favorite` is the choice of the account the list belongs to.
type Entry = { lastMessage: ChatPreview | null; favorite: boolean };

export type ChatListEntry = Entry & (
  // createdAt counts as the last activity of a room without messages.
  // `access`: what the account may do in the room, so an open room follows changed rights.
  | { kind: 'room'; id: string; name: string; isSystem: boolean; createdAt: string; access: 'read' | 'write' | 'moderate' }
  // A direct conversation exists only with a message, so lastMessage is set.
  | { kind: 'direct'; partner: ChatPerson; lastMessage: ChatPreview }
);

export const entryName = (entry: ChatListEntry) => entry.kind === 'room' ? entry.name : entry.partner.nickname;

export const entryTarget = (entry: ChatListEntry): ChatTargetRef =>
  entry.kind === 'room' ? { kind: 'room', id: entry.id } : { kind: 'direct', accountId: entry.partner.id };

const targetKey = (target: ChatTargetRef) => target.kind === 'room' ? `room:${target.id}` : `direct:${target.accountId}`;

const entryKey = (entry: ChatListEntry) => targetKey(entryTarget(entry));

const activity = (entry: ChatListEntry) => entry.kind === 'direct'
  ? entry.lastMessage.createdAt
  : entry.lastMessage?.createdAt ?? entry.createdAt;

const byName = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

// The latest activity first; chats with the same time are ordered by name.
export function sortChats(entries: readonly ChatListEntry[]): ChatListEntry[] {
  return [...entries].sort((a, b) => {
    const [first, second] = [activity(a), activity(b)];
    if (first !== second) return first < second ? 1 : -1;
    return byName.compare(entryName(a), entryName(b));
  });
}

export function setFavoriteEntry(
  entries: readonly ChatListEntry[], address: ChatTargetRef, favorite: boolean,
): ChatListEntry[] {
  const key = targetKey(address);
  return entries.map((entry) => entryKey(entry) === key ? { ...entry, favorite } : entry);
}

export function findEntry(entries: readonly ChatListEntry[], target: ChatTargetRef): ChatListEntry | undefined {
  const key = targetKey(target);
  return entries.find((entry) => entryKey(entry) === key);
}

// Case-insensitive substring of the room name, or of the partner's nickname and full name.
export function filterChats(entries: readonly ChatListEntry[], query: string): ChatListEntry[] {
  return entries.filter((entry) => matchesName(
    entry.kind === 'room' ? { nickname: entry.name, firstName: '', lastName: '' } : entry.partner, query,
  ));
}

// The chats with something unread for the home page, in the order of the list, at most `limit`.
export function unreadEntries(
  entries: readonly ChatListEntry[], unread: readonly ChatUnread[], limit: number,
): { entry: ChatListEntry; count: number }[] {
  return entries
    .map((entry) => ({ entry, count: unreadCountOf(unread, entryTarget(entry)) }))
    .filter(({ count }) => count > 0)
    .slice(0, limit);
}

// The second line of an entry. Rooms name the sender; own messages say "You" everywhere.
export function previewText(language: Language, entry: ChatListEntry, ownId: string): string {
  const { preview } = textsFor(language).chat;
  const message = entry.lastMessage;
  if (!message) return preview.none;
  if (message.body === null) return preview.removed;
  const body = message.body.replace(/\s+/g, ' ');
  if (message.senderId === ownId) return preview.own(body);
  return entry.kind === 'room' ? preview.sender(message.senderNickname, body) : body;
}

const isNewer = (message: ChatPreview, than: ChatPreview | null) => !than || message.createdAt > than.createdAt
  || (message.createdAt === than.createdAt && compareEntityIds(message.id, than.id) > 0);

// A live message moves its chat up. null: the chat is not listed yet, so the list has to be loaded again.
// `chat` names the room, or the partner of a direct conversation.
export function applyMessage(
  entries: readonly ChatListEntry[], chat: ChatTargetRef, message: ChatMessage,
): ChatListEntry[] | null {
  const found = findEntry(entries, chat);
  if (!found) return null;
  const preview: ChatPreview = {
    id: message.id, senderId: message.sender.id, senderNickname: message.sender.nickname,
    body: message.body, createdAt: message.createdAt,
  };
  // Delivery may arrive out of order; an older message does not replace a newer preview.
  if (!isNewer(preview, found.lastMessage)) return [...entries];
  return sortChats(entries.map((entry) => entry === found ? { ...found, lastMessage: preview } : entry));
}

// A loaded list decides which chats there are; a newer message that arrived live while it was on the way stays.
export function mergeChatList(current: readonly ChatListEntry[], loaded: readonly ChatListEntry[]): ChatListEntry[] {
  const known = new Map(current.map((entry) => [entryKey(entry), entry.lastMessage]));
  return sortChats(loaded.map((entry) => {
    const live = known.get(entryKey(entry));
    return live && isNewer(live, entry.lastMessage) ? { ...entry, lastMessage: live } : entry;
  }));
}
