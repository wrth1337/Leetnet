// What the bell lists and how it counts. The content behind it is loaded by server/notifications; which content
// is unread is decided by the queries in server/unread. Shared by server and browser.
import { isEntityId } from './entity-id';
import { chatAddress, type ChatPerson } from './chat-targets';

// Read entries kept under "Früher".
export const earlierLimit = 20;
// The most entries one request may mark as read; the browser sends more in several requests.
export const readBatchLimit = 100;

export type DirectNotification = {
  kind: 'direct';
  partner: ChatPerson;
  // Unread messages of the conversation; 0 under "Früher".
  count: number;
  // The last received message: marking it reads the whole conversation.
  lastMessageId: string;
  preview: string;
  // ISO 8601 in UTC.
  createdAt: string;
};

export type AnnouncementNotification = {
  kind: 'announcement';
  id: string;
  title: string;
  preview: string;
  createdAt: string;
};

export type NotificationEntry = DirectNotification | AnnouncementNotification;
export type Notifications = { fresh: NotificationEntry[]; earlier: NotificationEntry[] };
// What the browser loads: the entries and, as of the same moment, whether the account wants to hear them.
export type NotificationFeed = Notifications & { sound: boolean };

// At most one entry per conversation or announcement, so this names an entry across updates.
export const entryKey = (entry: NotificationEntry) =>
  entry.kind === 'direct' ? `direct:${entry.partner.id}` : `announcement:${entry.id}`;

// Where an entry leads; the page that is open there needs no toast.
export const notificationAddress = (entry: NotificationEntry) => entry.kind === 'direct'
  ? chatAddress({ kind: 'direct', accountId: entry.partner.id })
  : `/announcements/${entry.id}`;

const newestFirst = (a: NotificationEntry, b: NotificationEntry) => a.createdAt === b.createdAt
  ? entryKey(a).localeCompare(entryKey(b))
  : a.createdAt < b.createdAt ? 1 : -1;

// Splits one entry per target into "Neu" and "Früher", each newest first.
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

// What arrived since `seen`, oldest first: a new entry under "Neu" or a newer message of a conversation. The first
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

export const toastLimit = 3;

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
// target open (LANtern-Produktplan.md, "Tabs und Geräte").
export function showsToast(own: TabState, others: readonly TabState[], address: string): boolean {
  return own.visible && playsSound(own, others, address);
}

// Whether `own` plays the sound for `address`: as for the toast, but without any visible tab the one used last of
// all does.
export function playsSound(own: TabState, others: readonly TabState[], address: string): boolean {
  const visible = [own, ...others].filter((tab) => tab.visible);
  if (visible.some((tab) => tab.path === address) || (visible.length > 0 && !own.visible)) return false;
  const rivals = visible.length > 0 ? others.filter((tab) => tab.visible) : others;
  return rivals.every((tab) => tab.activeAt < own.activeAt || (tab.activeAt === own.activeAt && tab.id > own.id));
}

export const badgeLabel = (count: number) => count >= 10 ? '9+' : String(count);

// The number of new notifications in front of the window title; a number already there is replaced.
export function titleWithCount(title: string, count: number): string {
  const plain = title.replace(/^\(\d+\) /, '');
  return count > 0 ? `(${count}) ${plain}` : plain;
}

// What reading names: a message, which reads its chat up to there, or an announcement. A conversation's entry
// names its last message.
export type ReadEntryRef = { kind: 'message'; messageId: string } | { kind: 'announcement'; id: string };

export const readEntryRefOf = (entry: NotificationEntry): ReadEntryRef =>
  entry.kind === 'direct' ? { kind: 'message', messageId: entry.lastMessageId } : { kind: 'announcement', id: entry.id };

function readEntryRef(value: unknown): ReadEntryRef | null {
  if (typeof value !== 'object' || value === null) return null;
  const { kind, id, messageId } = value as Record<string, unknown>;
  if (kind === 'message' && isEntityId(messageId)) return { kind, messageId: messageId as string };
  return kind === 'announcement' && isEntityId(id) ? { kind, id: id as string } : null;
}

// The entries of a read request; null if anything about them is malformed.
export function readEntryRefs(value: unknown): ReadEntryRef[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > readBatchLimit) return null;
  const refs = value.map(readEntryRef);
  return refs.every((ref) => ref !== null) ? refs : null;
}
