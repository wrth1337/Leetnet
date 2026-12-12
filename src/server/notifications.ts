// The notifications of one account, derived on every request from content, current rights and read state,
// and reading them. Nothing about a notification is stored.
import 'server-only';
import { matchTab } from '@/domain/tournament-groups';
import type { TournamentFormat } from '@/domain/tournaments';
import { buildNotifications, earlierLimit, type NotificationEntry, type NotificationFeed, type Notifications,
  type ReadEntryRef, type ResultNotification } from '@/domain/notifications';
import { excerptOf } from '@/domain/excerpt';
import { unreadCountCap } from '@/domain/unread';
import { listReadableChats } from './chat/access';
import { personColumns, toPerson, type PersonRow } from './chat/direct';
import { getDatabasePool, utcTimestamp } from './database';
import { readEnabledFeatures } from './features';
import { markAnnouncementRead, markChatReadUpTo, markInvitationRead, markResultRead } from './read-state';
import { publishToAccount } from './realtime/hub';
import { countUnread, newAnnouncementSql } from './unread';
import { notifyingAnnouncementSql } from './announcement-access';
import { openRegistrationSql, openReportSql, reportRecipientSql } from './tournament-change';

type Actor = Parameters<typeof listReadableChats>[0] & { id: string; readBaselineAt: string };

// The list shows one line, so the rest of a long message stays on the server.
const previewLength = 200;

type DirectRow = PersonRow & { conversationId: string; messageId: string; body: string; createdAt: string };
type AnnouncementRow = { id: string; title: string; body: string; createdAt: string; unread: boolean };
type InvitationRow = PersonRow & {
  teamId: string; teamName: string; tournamentId: string; tournamentTitle: string; createdAt: string; unread: boolean;
  // Null for a leaderboard, whose invitations do not expire with time.
  expiresInMs: number | null;
};
type ResultRow = Omit<ResultNotification, 'kind' | 'tab'> & { unread: boolean; format: TournamentFormat; group: number | null };

// The name of an entry: the team or the nickname of the single player.
const entryNameSql = (entryId: string) =>
  `(SELECT coalesce(team.name, account.nickname) FROM tournament_entries e
    LEFT JOIN tournament_teams team ON team.id = e.team_id
    LEFT JOIN accounts account ON account.id = e.account_id WHERE e.id = ${entryId})`;

export async function loadNotifications(actor: Actor): Promise<Notifications & Pick<NotificationFeed, 'expiresInMs'>> {
  const pool = getDatabasePool();
  // A switched-off area notifies of nothing; its entries are back once it is on again.
  const enabled = await readEnabledFeatures();
  const none = Promise.resolve({ rows: [] });
  const readable = enabled.has('chat') ? await listReadableChats(actor) : [];
  const announcementParams: unknown[] = [actor.id, actor.readBaselineAt];
  const notifying = notifyingAnnouncementSql(actor, 'n', announcementParams);
  const [unreadChats, directs, announcements, invitations, results] = await Promise.all([
    countUnread(actor, readable),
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
    // Every new announcement (up to the cap) and the newest read ones. Own, withdrawn and those addressed to others
    // never notify.
    !enabled.has('announcements') ? none : pool.query<AnnouncementRow>(
      `WITH shown AS (
         SELECT n.id, n.title, n.body, n.created_at, ${newAnnouncementSql('$1', '$2')} AS new
         FROM announcements n WHERE ${notifying}
       ), newest_new AS (SELECT id FROM shown WHERE new ORDER BY created_at DESC, id DESC LIMIT ${unreadCountCap})
       SELECT id::text AS id, title, body, ${utcTimestamp('created_at')} AS "createdAt",
              id IN (SELECT id FROM newest_new) AS unread
       FROM shown
       WHERE id IN (SELECT id FROM newest_new)
          OR id IN (SELECT id FROM shown WHERE id NOT IN (SELECT id FROM newest_new) ORDER BY created_at DESC, id DESC LIMIT ${earlierLimit})`,
      announcementParams,
    ),
    // Open invitations count only while the registration of their tournament is open.
    !enabled.has('tournaments') ? none : pool.query<InvitationRow>(
      `SELECT ${personColumns}, team.id::text AS "teamId", team.name AS "teamName", t.id::text AS "tournamentId",
              t.title AS "tournamentTitle", ${utcTimestamp('i.created_at')} AS "createdAt", i.read_at IS NULL AS unread,
              CASE WHEN t.format <> 'leaderboard'
                THEN ceil(extract(epoch FROM t.registration_closes_at - CURRENT_TIMESTAMP) * 1000)::float8 END AS "expiresInMs"
       FROM tournament_team_invitations i
       JOIN tournament_teams team ON team.id = i.team_id
       JOIN tournaments t ON t.id = i.tournament_id
       JOIN accounts a ON a.id = i.invited_by
       WHERE i.account_id = $1 AND ${openRegistrationSql('t')}`,
      [actor.id],
    ),
    // Reports that ask this account to answer. Who that is follows the current captain.
    !enabled.has('tournaments') ? none : pool.query<ResultRow>(
      `SELECT m.id::text AS "matchId", r.revision, t.id::text AS "tournamentId", t.title AS "tournamentTitle",
              ${entryNameSql('m.home_entry_id')} AS home, ${entryNameSql('m.away_entry_id')} AS away,
              r.home_score AS "homeScore", r.away_score AS "awayScore", ${utcTimestamp('r.reported_at')} AS "createdAt",
              r.read_by IS DISTINCT FROM $1 AS unread, t.format, m.group_number AS "group"
       FROM tournament_match_reports r
       JOIN tournament_matches m ON m.id = r.match_id
       JOIN tournaments t ON t.id = m.tournament_id
       WHERE ${openReportSql('t', 'm', 'r')} AND ${reportRecipientSql('m', 'r')} = $1`,
      [actor.id],
    ),
  ]);

  const unreadCounts = new Map(unreadChats.filter((chat) => chat.kind === 'direct').map((chat) => [chat.id, chat.count]));
  const entries: (NotificationEntry & { unread: boolean })[] = [
    ...directs.rows.map(({ conversationId, messageId, body, createdAt, ...person }) => {
      const count = unreadCounts.get(conversationId) ?? 0;
      return {
        kind: 'direct' as const, partner: toPerson(person), count, lastMessageId: messageId,
        preview: body.replace(/\s+/g, ' '), createdAt, unread: count > 0,
      };
    }),
    ...announcements.rows.map(({ id, title, body, createdAt, unread }) => ({
      kind: 'announcement' as const, id, title, preview: body, createdAt, unread,
    })),
    ...invitations.rows.map((row) => ({
      kind: 'invitation' as const, teamId: row.teamId, teamName: row.teamName, tournamentId: row.tournamentId,
      tournamentTitle: row.tournamentTitle, inviter: toPerson(row), createdAt: row.createdAt, unread: row.unread,
    })),
    ...results.rows.map(({ format, group, ...row }) => ({ kind: 'result' as const, ...row, tab: matchTab(format, group) })),
  ];
  const result = buildNotifications(entries);
  // Only what is shown gets its Markdown parsed.
  const withExcerpt = (entry: NotificationEntry) =>
    entry.kind === 'announcement' ? { ...entry, preview: excerptOf(entry.preview) } : entry;
  const expiries = invitations.rows.flatMap((row) => row.expiresInMs ?? []);
  return {
    fresh: result.fresh.map(withExcerpt),
    earlier: result.earlier.map(withExcerpt),
    expiresInMs: expiries.length > 0 ? Math.min(...expiries) : null,
  };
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
      } else if (entry.kind === 'invitation') {
        const marked = await markInvitationRead(actor.id, entry.teamId);
        changed ||= marked;
      } else if (entry.kind === 'result') {
        const marked = await markResultRead(actor.id, entry.matchId, entry.revision);
        changed ||= marked;
      } else {
        const result = await markAnnouncementRead(actor, entry.id);
        changed ||= result === 'marked';
      }
    }
  } finally {
    if (changed) publishToAccount(actor.id, 'notifications:changed', {});
  }
}
