// The notifications of one account, derived on every request from content, current rights and read state,
// and reading them. Nothing about a notification is stored.
import 'server-only';
import { buildNotifications, earlierLimit, type NotificationEntry, type Notifications,
  type ReadEntryRef } from '@/domain/notifications';
import { excerptOf } from '@/domain/excerpt';
import { listReadableChats } from './chat/access';
import { personColumns, toPerson, type PersonRow } from './chat/direct';
import { getDatabasePool, utcTimestamp } from './database';
import { markAnnouncementRead, markChatReadUpTo } from './read-state';
import { publishToAccount } from './realtime/hub';
import { loadUnread, notifyingAnnouncement } from './unread';

type Actor = Parameters<typeof loadUnread>[0];

// The list shows one line, so the rest of a long message stays on the server.
const previewLength = 200;

type DirectRow = PersonRow & { conversationId: string; messageId: string; body: string; createdAt: string };
type AnnouncementRow = { id: string; title: string; body: string; createdAt: string };

export async function loadNotifications(actor: Actor): Promise<Notifications> {
  const pool = getDatabasePool();
  const readable = await listReadableChats(actor);
  const unread = await loadUnread(actor, readable);
  const [directs, announcements] = await Promise.all([
    // Per readable conversation the last received message; one without such a message notifies of nothing.
    pool.query<DirectRow>(
      `SELECT ${personColumns}, c.id::text AS "conversationId", m.id::text AS "messageId",
              left(m.body, ${previewLength}) AS body, ${utcTimestamp('m.created_at')} AS "createdAt"
       FROM unnest($1::bigint[]) AS c(id)
       CROSS JOIN LATERAL (
         SELECT id, sender_id, body, created_at FROM chat_messages
         WHERE conversation_id = c.id AND sender_id <> $2 AND removed_at IS NULL
         ORDER BY created_at DESC, id DESC LIMIT 1
       ) m
       JOIN accounts a ON a.id = m.sender_id`,
      [readable.filter((chat) => chat.kind === 'direct').map((chat) => chat.id), actor.id],
    ),
    // Every unread announcement and the newest read ones. Own and withdrawn ones never notify.
    pool.query<AnnouncementRow>(
      `WITH shown AS (SELECT id, title, body, created_at FROM announcements WHERE ${notifyingAnnouncement('$1')})
       SELECT id::text AS id, title, body, ${utcTimestamp('created_at')} AS "createdAt" FROM shown
       WHERE id = ANY($2::bigint[])
          OR id IN (SELECT id FROM shown WHERE NOT id = ANY($2::bigint[]) ORDER BY created_at DESC, id DESC LIMIT ${earlierLimit})`,
      [actor.id, unread.announcements],
    ),
  ]);

  const unreadCounts = new Map(unread.chats.filter((chat) => chat.kind === 'direct').map((chat) => [chat.id, chat.count]));
  const newAnnouncements = new Set(unread.announcements);
  const entries: (NotificationEntry & { unread: boolean })[] = [
    ...directs.rows.map(({ conversationId, messageId, body, createdAt, ...person }) => {
      const count = unreadCounts.get(conversationId) ?? 0;
      return {
        kind: 'direct' as const, partner: toPerson(person), count, lastMessageId: messageId,
        preview: body.replace(/\s+/g, ' '), createdAt, unread: count > 0,
      };
    }),
    ...announcements.rows.map(({ id, title, body, createdAt }) => ({
      kind: 'announcement' as const, id, title, preview: body, createdAt, unread: newAnnouncements.has(id),
    })),
  ];
  const result = buildNotifications(entries);
  // Only what is shown gets its Markdown parsed.
  const withExcerpt = (entry: NotificationEntry) =>
    entry.kind === 'announcement' ? { ...entry, preview: excerptOf(entry.preview) } : entry;
  return { fresh: result.fresh.map(withExcerpt), earlier: result.earlier.map(withExcerpt) };
}

// Reading entries moves the read state of their targets. Unknown and unreadable ones are skipped without telling
// them apart. All of the account's tabs and devices then load their state again, also after a failure part way.
export async function markNotificationsRead(actor: Actor, entries: readonly ReadEntryRef[]): Promise<void> {
  let changed = false;
  try {
    for (const entry of entries) {
      if (entry.kind === 'message') {
        const result = await markChatReadUpTo(actor, entry.messageId);
        changed ||= result !== 'not-found' && result.moved;
      } else {
        const result = await markAnnouncementRead(actor.id, entry.id);
        changed ||= result === 'marked';
      }
    }
  } finally {
    if (changed) publishToAccount(actor.id, 'notifications:changed', {});
  }
}
