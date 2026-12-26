// What the bell lists and how it counts. The content behind it is loaded by server/notifications; which content
// is unread is decided by the queries in server/unread. Shared by server and browser.
import type { MatchTab } from './tournament-groups';
import { isEntityId } from './entity-id';
import { chatAddress, type ChatPerson, type ChatTargetRef } from './chat-targets';
import type { Language } from './i18n/languages';
import { textsFor } from './i18n/texts';
import { roomLabel } from './room-name';
import { unreadLabel } from './unread';

// Read entries kept under "Earlier".
export const earlierLimit = 20;
// The most entries one request may mark as read; the browser sends more in several requests.
export const readBatchLimit = 100;

type DirectNotification = {
  kind: 'direct';
  partner: ChatPerson;
  // Unread messages of the conversation; 0 under "Earlier".
  count: number;
  // The last received message: marking it reads the whole conversation.
  lastMessageId: string;
  preview: string;
  // ISO 8601 in UTC.
  createdAt: string;
};

type AnnouncementNotification = {
  kind: 'announcement';
  id: string;
  title: string;
  preview: string;
  createdAt: string;
};

// An open invitation into a team. It goes away once it is answered or no longer valid.
export type InvitationNotification = {
  kind: 'invitation';
  teamId: string;
  teamName: string;
  tournamentId: string;
  tournamentTitle: string;
  inviter: ChatPerson;
  createdAt: string;
};

// A reported result the account is asked to confirm. It goes away once the report is answered or no longer valid.
export type ResultNotification = {
  kind: 'result';
  matchId: string;
  // Where the tournament shows the match.
  tab: MatchTab;
  revision: number;
  tournamentId: string;
  tournamentTitle: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  // When it was reported or last changed.
  createdAt: string;
};

// Unread messages of a room that mention the account, bundled per room until the room is read.
export type MentionNotification = {
  kind: 'mention';
  room: { id: string; name: string; isSystem: boolean };
  // Who wrote the newest mention.
  sender: ChatPerson;
  // Unread mentions in the room.
  count: number;
  // The newest mention: marking it reads the room up to there.
  lastMessageId: string;
  preview: string;
  createdAt: string;
};

export type NotificationEntry =
  DirectNotification | AnnouncementNotification | InvitationNotification | ResultNotification | MentionNotification;
export type Notifications = { fresh: NotificationEntry[]; earlier: NotificationEntry[] };
// What the browser loads: the entries and, as of the same moment, whether the account wants to hear them.
export type NotificationFeed = Notifications & {
  sound: boolean;
  // Milliseconds until an entry expires on its own, which nothing signals; the browser then loads again.
  expiresInMs: number | null;
};

// At most one entry per conversation, announcement, team invitation or match, so this names an entry across updates.
export function entryKey(entry: NotificationEntry) {
  if (entry.kind === 'direct') return `direct:${entry.partner.id}`;
  if (entry.kind === 'result') return `result:${entry.matchId}`;
  if (entry.kind === 'mention') return `mention:${entry.room.id}`;
  return entry.kind === 'announcement' ? `announcement:${entry.id}` : `invitation:${entry.teamId}`;
}

// Where an entry leads; the page that is open there needs no toast.
export function notificationAddress(entry: NotificationEntry) {
  if (entry.kind === 'direct') return chatAddress({ kind: 'direct', accountId: entry.partner.id });
  if (entry.kind === 'result') return `/tournaments/${entry.tournamentId}/${entry.tab}?match=${entry.matchId}`;
  if (entry.kind === 'mention') return chatAddress({ kind: 'room', id: entry.room.id });
  return entry.kind === 'announcement' ? `/announcements/${entry.id}` : `/tournaments/${entry.tournamentId}`;
}

// The page of an address. Tabs tell their path without a query, which only chooses something on that page.
export const pageOf = (address: string) => address.split('?')[0]!;

// "3 mentions in General", or "LKoch mentioned you in General" for one.
export const mentionTitle = (language: Language, { room, sender, count }: MentionNotification) => {
  const texts = textsFor(language).notifications;
  const name = roomLabel(language, room);
  return count > 1 ? texts.mentions(unreadLabel(count), name) : texts.mentionedBy(sender.nickname, name);
};

// "LKoch invites you to team Null Pointer"
export const invitationTitle = (language: Language, { inviter, teamName }: InvitationNotification) =>
  textsFor(language).notifications.invitation(inviter.nickname, teamName);

// "Confirm result: Null Pointer 13 : 7 Byte Club", with a score that does not break apart.
export const resultTitle = (language: Language, { home, homeScore, awayScore, away }: ResultNotification) =>
  textsFor(language).notifications.result(home, homeScore, awayScore, away);

const newestFirst = (a: NotificationEntry, b: NotificationEntry) => a.createdAt === b.createdAt
  ? entryKey(a).localeCompare(entryKey(b))
  : a.createdAt < b.createdAt ? 1 : -1;

// Splits one entry per target into "New" and "Earlier", each newest first.
export function buildNotifications(
  entries: readonly (NotificationEntry & { unread: boolean })[],
): Notifications {
  const strip = (candidate: NotificationEntry & { unread: boolean }): NotificationEntry => {
    const entry: NotificationEntry & { unread?: boolean } = { ...candidate };
    delete entry.unread;
    return entry;
  };
  return {
    fresh: entries.filter((entry) => entry.unread).map(strip).sort(newestFirst),
    earlier: entries.filter((entry) => !entry.unread).map(strip).sort(newestFirst).slice(0, earlierLimit),
  };
}

// The newest time each entry has been seen with.
export type SeenEntries = ReadonlyMap<string, string>;

// What arrived since `seen`, oldest first: a new entry under "New" or a newer message of a conversation. The first
// state a tab loads (`seen` null) is where it starts from, so nothing of it counts as arrived.
export function arrivedEntries(seen: SeenEntries | null, { fresh, earlier }: Notifications) {
  const next = new Map(seen);
  const arrived = seen
    ? fresh.filter((entry) => !(seen.get(entryKey(entry))! >= entry.createdAt)).reverse()
    : [];
  for (const entry of [...fresh, ...earlier]) {
    const key = entryKey(entry);
    if (!(next.get(key)! >= entry.createdAt)) next.set(key, entry.createdAt);
  }
  return { arrived, seen: next };
}

const toastLimit = 3;

// The shown toasts, front first, after `arrived` (oldest first) came in. A toast the user points at or has the
// focus in (`held`) stays in front, so what is about to be clicked does not move away.
export function stackToasts(current: readonly string[], arrived: readonly string[], held: string | null): string[] {
  const stack = [...arrived].reverse().concat(current.filter((key) => !arrived.includes(key)));
  const keeps = held !== null && current.includes(held);
  return (keeps ? [held, ...stack.filter((key) => key !== held)] : stack).slice(0, toastLimit);
}

// One open tab of the account in this browser, as the tabs tell each other.
export type TabState = { id: string; visible: boolean; activeAt: number; path: string };

// Whether `own` shows the toast for `address`: it is the visible tab used last, and no visible tab has the
// target open.
export function showsToast(own: TabState, others: readonly TabState[], address: string): boolean {
  return own.visible && playsSound(own, others, address);
}

// Whether `own` plays the sound for `address`: as for the toast, but without any visible tab the one used last of
// all does.
export function playsSound(own: TabState, others: readonly TabState[], address: string): boolean {
  const visible = [own, ...others].filter((tab) => tab.visible);
  if (visible.some((tab) => tab.path === pageOf(address)) || (visible.length > 0 && !own.visible)) return false;
  const rivals = visible.length > 0 ? others.filter((tab) => tab.visible) : others;
  return rivals.every((tab) => tab.activeAt < own.activeAt || (tab.activeAt === own.activeAt && tab.id > own.id));
}

export const badgeLabel = (count: number) => count >= 10 ? '9+' : String(count);

// The number in the window title: every chat with something unread once, rooms included, plus the new entries of
// the bell. A direct conversation and a room with mentions are among the chats already.
export const tabTitleCount = (unreadChats: number, fresh: readonly NotificationEntry[]) =>
  unreadChats + fresh.filter((entry) => entry.kind !== 'direct' && entry.kind !== 'mention').length;

// Puts that number in front of the window title; a number already there is replaced.
export function titleWithCount(title: string, count: number): string {
  const plain = title.replace(/^\(\d+\) /, '');
  return count > 0 ? `(${count}) ${plain}` : plain;
}

// What reading names: a message, which reads its chat up to there, an announcement, the invitation into a team, or
// a report of a result as it was shown. A conversation's entry names its last message.
export type ReadEntryRef =
  | { kind: 'message'; messageId: string }
  | { kind: 'announcement'; id: string }
  | { kind: 'invitation'; teamId: string }
  | { kind: 'result'; matchId: string; revision: number };

export function readEntryRefOf(entry: NotificationEntry): ReadEntryRef {
  if (entry.kind === 'direct' || entry.kind === 'mention') return { kind: 'message', messageId: entry.lastMessageId };
  if (entry.kind === 'result') return { kind: 'result', matchId: entry.matchId, revision: entry.revision };
  return entry.kind === 'announcement'
    ? { kind: 'announcement', id: entry.id }
    : { kind: 'invitation', teamId: entry.teamId };
}

function readEntryRef(value: unknown): ReadEntryRef | null {
  if (typeof value !== 'object' || value === null) return null;
  const { kind, id, messageId, teamId, matchId, revision } = value as Record<string, unknown>;
  if (kind === 'result' && isEntityId(matchId) && Number.isInteger(revision) && (revision as number) > 0) {
    return { kind, matchId: matchId as string, revision: revision as number };
  }
  if (kind === 'message' && isEntityId(messageId)) return { kind, messageId: messageId as string };
  if (kind === 'invitation' && isEntityId(teamId)) return { kind, teamId: teamId as string };
  return kind === 'announcement' && isEntityId(id) ? { kind, id: id as string } : null;
}

// The entries of a read request; null if anything about them is malformed.
export function readEntryRefs(value: unknown): ReadEntryRef[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > readBatchLimit) return null;
  const refs = value.map(readEntryRef);
  return refs.every((ref) => ref !== null) ? refs : null;
}

// Whether reading a conversation up to a message changes what the bell shows: a direct conversation is listed there,
// a room only with a mention. `mentioned`: one of the messages just read mentions the account.
export function readingChangesBell(feed: Notifications | null, target: ChatTargetRef, mentioned: boolean): boolean {
  if (target.kind === 'direct' || mentioned || !feed) return true;
  return feed.fresh.some((entry) => entry.kind === 'mention' && entry.room.id === target.id);
}

// The form of a Socket.IO connection id, as a client names its own connection.
export const isConnectionId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,40}$/.test(value);
