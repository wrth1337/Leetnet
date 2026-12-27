import 'server-only';
import type { PoolClient } from 'pg';
import {
  canCreateAnnouncement, canDeleteAnnouncement, canEditAnnouncement, formatAnnouncementCursor, type AnnouncementCursor,
} from '@/domain/announcements';
import { audienceInput, type AudienceProblem, type GroupViewer } from '@/domain/audience';
import { normalizeContentInput } from '@/domain/content-input';
import type { ContentEditorState } from '@/domain/content-conflict';
import { parseVersion } from '@/domain/edit-version';
import { isEntityId } from '@/domain/entity-id';
import { toBerlinLocalInput } from '@/domain/schedule';
import { formatDay, formatExactTime, formatRelativeTime } from '@/domain/time-format';
import { announcementAudienceSql, notifyingAnnouncementSql, publicAnnouncementSql, visibleAnnouncementSql } from './announcement-access';
import { withExcerpts, type ContentDetail, type ContentForEditor } from './content';
import { recordAdminEvent } from './admin-events';
import { getDatabasePool, inTransaction, utcTimestamp } from './database';
import { labelGroupTags, listGroupTags, lockChosenGroups, type GroupTagData, type StoredGroupTag } from './groups';
import { decodePageMark, encodePageMark } from './page-marks';
import { publishToAll } from './realtime/hub';
import { applyPollChange, pollSectionForEditor, PollRejected, readPollChange, type PollForm, type PollSaveProblem } from './polls';
import { isFeatureEnabled } from './features';
import { newAnnouncementSql } from './unread';
import { initialsOf } from '@/domain/initials';
import { excerptOf } from '@/domain/excerpt';
import { screenExcerptLength, type ScreenAnnouncement } from '@/domain/screen';
import type { Language } from '@/domain/i18n/languages';

type Actor = Parameters<typeof canEditAnnouncement>[0] & GroupViewer;

// The "visible to" choice as the form sends it; see `audienceInput`.
export type AudienceForm = { mode: unknown; groupIds: readonly unknown[] };
// `outdated` carries the stored announcement for someone who saved an older version of it.
export type AnnouncementSaveResult = 'forbidden' | 'invalid' | 'not-found' | 'version-missing' | AudienceProblem | PollSaveProblem
  | { id: string; version: number } | { outdated: AnnouncementForEditor };

// Open bells load their entries again. The signal says nothing about the announcement, so everyone may get it.
const announcementsChanged = () => publishToAll('notifications:changed', {});
export type AnnouncementDetail = ContentDetail & {
  withdrawn: boolean; authorId: string; authorFirstName: string; authorLastName: string; audience: GroupTagData[];
};

async function writeAudience(client: PoolClient, announcementId: string, groupIds: readonly string[]) {
  await client.query('DELETE FROM announcement_audience WHERE announcement_id = $1', [announcementId]);
  await client.query(
    'INSERT INTO announcement_audience (announcement_id, group_id) SELECT $1, unnest($2::bigint[])', [announcementId, groupIds],
  );
}

// A chosen group that does not exist (any more).
function saveProblem(error: unknown): 'unknown-group' | PollSaveProblem {
  if (error instanceof PollRejected) return error.problem;
  const { code, constraint } = error as { code?: string; constraint?: string };
  if (code === '23503' && constraint === 'announcement_audience_group_id_fkey') return 'unknown-group';
  throw error;
}

export async function createAnnouncement(
  account: Actor, title: unknown, body: unknown, audience?: AudienceForm, pollForm?: PollForm,
): Promise<Exclude<AnnouncementSaveResult, { outdated: AnnouncementForEditor }>> {
  if (!canCreateAnnouncement(account)) return 'forbidden';
  const input = normalizeContentInput(title, body);
  if (!input) return 'invalid';
  const groupIds = audienceInput(audience?.mode, audience?.groupIds ?? []);
  if (typeof groupIds === 'string') return groupIds;
  const poll = await readPollChange(pollForm);
  if (typeof poll === 'string') return poll;
  let id: string;
  try {
    // Announcement and audience are stored together, so a restricted one is never open in between.
    id = await inTransaction(async (client) => {
      const { rows: [announcement] } = await client.query<{ id: string }>(
        'INSERT INTO announcements (author_id, title, body) VALUES ($1, $2, $3) RETURNING id::text AS id',
        [account.id, input.title, input.body],
      );
      if (groupIds) await writeAudience(client, announcement!.id, groupIds);
      if (poll) await applyPollChange(client, announcement!.id, poll);
      return announcement!.id;
    });
  } catch (error) {
    return saveProblem(error);
  }
  announcementsChanged();
  return { id, version: 1 };
}

export async function updateAnnouncement(
  account: Actor, announcementId: string, loadedVersion: unknown, title: unknown, body: unknown, audience?: AudienceForm,
  pollForm?: PollForm,
): Promise<AnnouncementSaveResult> {
  const announcement = await readAnnouncementForEditor(account, announcementId);
  if (!announcement) return 'not-found';
  if (!canEditAnnouncement(account)) return 'forbidden';
  const input = normalizeContentInput(title, body);
  if (!input) return 'invalid';
  const groupIds = audienceInput(audience?.mode, audience?.groupIds ?? []);
  if (typeof groupIds === 'string') return groupIds;
  // Without the version there is nothing to compare with, and saving would overwrite blindly.
  const version = parseVersion(loadedVersion);
  if (version === null) return 'version-missing';
  // Answered before the poll is checked, which would judge choices made on the outdated announcement. The UPDATE below
  // decides for saves at the same moment.
  if (announcement.version !== version) return { outdated: announcement };
  const poll = await readPollChange(pollForm);
  if (typeof poll === 'string') return poll;
  try {
    const saved = await inTransaction(async (client) => {
      if (groupIds) await lockChosenGroups(client, groupIds);
      const params: unknown[] = [input.title, input.body, announcementId, version, String(account.id)];
      const result = await client.query(
        `UPDATE announcements n SET title = $1, body = $2, updated_at = CURRENT_TIMESTAMP, version = version + 1, updated_by = $5
         WHERE n.id = $3 AND n.version = $4 AND ${visibleAnnouncementSql(account, 'n', params)}`, params,
      );
      // Nothing else is written then: the version or the right to see it changed since it was read.
      if (result.rowCount !== 1) return false;
      if (groupIds) await writeAudience(client, announcementId, groupIds);
      if (poll) await applyPollChange(client, announcementId, poll);
      return true;
    });
    if (!saved) {
      const stored = await readAnnouncementForEditor(account, announcementId);
      return stored ? { outdated: stored } : 'not-found';
    }
  } catch (error) {
    return saveProblem(error);
  }
  announcementsChanged();
  return { id: announcementId, version: version + 1 };
}

export type AnnouncementForEditor = ContentForEditor & {
  audienceGroupIds: string[]; version: number; updatedAt: Date; changedBy: string | null;
};

// The announcement as the editor holds it, with the choices it offers.
export async function announcementEditorState(language: Language, announcement: AnnouncementForEditor): Promise<ContentEditorState> {
  return {
    title: announcement.title, body: announcement.body, images: [], hierarchy: null,
    readers: { groups: await listGroupTags(language), selected: announcement.audienceGroupIds },
    poll: (await pollSectionForEditor(announcement.id))?.current,
  };
}

// Null for an announcement the viewer may not see, as for one that does not exist.
export async function readAnnouncementForEditor(viewer: GroupViewer, announcementId: string): Promise<AnnouncementForEditor | null> {
  if (!isEntityId(announcementId)) return null;
  const params: unknown[] = [announcementId];
  const { rows: [announcement] } = await getDatabasePool().query<AnnouncementForEditor>(
    `SELECT n.id::text AS id, n.title, n.body, n.version, n.updated_at AS "updatedAt", u.nickname AS "changedBy",
            ARRAY(SELECT group_id::text FROM announcement_audience WHERE announcement_id = n.id) AS "audienceGroupIds"
     FROM announcements n LEFT JOIN accounts u ON u.id = n.updated_by WHERE n.id = $1 AND ${visibleAnnouncementSql(viewer, 'n', params)}`, params,
  );
  return announcement ?? null;
}

export async function readAnnouncement(language: Language, viewer: GroupViewer, announcementId: string): Promise<AnnouncementDetail | null> {
  if (!isEntityId(announcementId)) return null;
  const params: unknown[] = [announcementId];
  const { rows: [announcement] } = await getDatabasePool().query<Omit<AnnouncementDetail, 'audience'> & { audience: StoredGroupTag[] }>(
    `SELECT n.id::text AS id, n.title, n.body, a.nickname AS "authorName",
            n.author_id::text AS "authorId", a.first_name AS "authorFirstName", a.last_name AS "authorLastName",
            n.created_at AS "createdAt", n.withdrawn_at IS NOT NULL AS withdrawn,
            ${announcementAudienceSql('n.id')} AS audience
     FROM announcements n JOIN accounts a ON a.id = n.author_id
     WHERE n.id = $1 AND ${visibleAnnouncementSql(viewer, 'n', params)}`, params,
  );
  return announcement ? { ...announcement, audience: labelGroupTags(language, announcement.audience) } : null;
}

// An announcement as lists show it. The times are spelled out here; the age is the one at the time of loading.
export type AnnouncementEntry = {
  id: string; title: string; excerpt: string; authorId: string; authorName: string; authorInitials: string; commentCount: number;
  // Not read by this viewer yet, as the bell counts it.
  unread: boolean;
  // Votes cast by how many people, for an announcement with a poll while polls are on; null without one.
  pollVoters: number | null;
  publishedAt: string; publishedExact: string; publishedAge: string; audience: GroupTagData[];
};
export type AnnouncementList = { announcements: AnnouncementEntry[]; nextCursor: string | null };

// The `limit` newest published announcements the viewer may see, or the newest ones after `before`. `nextCursor` null:
// nothing older.
export async function listActiveAnnouncements(
  language: Language, viewer: GroupViewer & { readBaselineAt: string }, limit: number, before: AnnouncementCursor | null = null,
): Promise<AnnouncementList> {
  // One more than asked for tells whether there is anything older.
  const params: unknown[] = before ? [limit + 1, before.micros, before.id] : [limit + 1];
  const account = `$${params.push(String(viewer.id))}::bigint`;
  const baseline = `$${params.push(viewer.readBaselineAt)}`;
  const polls = await isFeatureEnabled('polls');
  const unread = `(${notifyingAnnouncementSql(viewer, 'n', params)} AND ${newAnnouncementSql(account, baseline)})`;
  const { rows } = await getDatabasePool().query<{
    id: string; title: string; body: string; authorId: string; authorName: string; createdAt: Date; micros: string; commentCount: number;
    audience: StoredGroupTag[]; firstName: string; lastName: string; unread: boolean; pollVoters: number | null;
  }>(
    `SELECT n.id::text AS id, n.title, n.body, n.author_id::text AS "authorId", a.nickname AS "authorName", n.created_at AS "createdAt",
            a.first_name AS "firstName", a.last_name AS "lastName", ${unread} AS unread,
            (extract(epoch FROM n.created_at) * 1000000)::bigint::text AS micros,
            (SELECT count(*)::int FROM announcement_comments c WHERE c.announcement_id = n.id) AS "commentCount",
            ${polls ? `CASE WHEN EXISTS (SELECT 1 FROM announcement_polls p WHERE p.announcement_id = n.id)
              THEN (SELECT count(DISTINCT v.account_id)::int FROM announcement_poll_votes v WHERE v.announcement_id = n.id) END` : 'NULL::int'} AS "pollVoters",
            ${announcementAudienceSql('n.id')} AS audience
     FROM announcements n JOIN accounts a ON a.id = n.author_id
     WHERE n.withdrawn_at IS NULL AND ${visibleAnnouncementSql(viewer, 'n', params)}
       ${before ? `AND (n.created_at, n.id) < (timestamptz 'epoch' + $2::bigint * interval '1 microsecond', $3::bigint)` : ''}
     ORDER BY n.created_at DESC, n.id DESC LIMIT $1`, params,
  );
  const shown = rows.slice(0, limit);
  const last = shown.at(-1);
  const now = Date.now();
  return {
    announcements: withExcerpts(shown).map(({ id, title, excerpt, authorId, authorName, firstName, lastName, commentCount, unread, pollVoters, createdAt, audience }) => ({
      id, title, excerpt, authorId, authorName, commentCount, unread, pollVoters, audience: labelGroupTags(language, audience),
      authorInitials: initialsOf(firstName, lastName, authorName),
      publishedAt: createdAt.toISOString(),
      publishedExact: formatExactTime(language, createdAt),
      publishedAge: formatRelativeTime(language, createdAt.getTime(), now) ?? formatDay(language, createdAt),
    })),
    nextCursor: rows.length > limit && last ? formatAnnouncementCursor(last) : null,
  };
}

// The newest published announcements that are addressed to everyone, for the projector.
export async function listScreenAnnouncements(language: Language, limit: number): Promise<ScreenAnnouncement[]> {
  const { rows } = await getDatabasePool().query<{ id: string; title: string; body: string; authorName: string; createdAt: Date }>(
    `SELECT n.id::text AS id, n.title, n.body, a.nickname AS "authorName", n.created_at AS "createdAt"
     FROM announcements n JOIN accounts a ON a.id = n.author_id
     WHERE n.withdrawn_at IS NULL AND ${publicAnnouncementSql('n')}
     ORDER BY n.created_at DESC, n.id DESC LIMIT $1`, [limit],
  );
  const now = Date.now();
  return rows.map(({ id, title, body, authorName, createdAt }) => ({
    id, title, authorName, excerpt: excerptOf(body, screenExcerptLength),
    publishedAge: formatRelativeTime(language, createdAt.getTime(), now) ?? formatDay(language, createdAt),
  }));
}

export type WithdrawnAnnouncement = {
  id: string; title: string; authorId: string; authorName: string; withdrawnAt: Date; audience: GroupTagData[];
};

// The caller checks canEditAnnouncement: only those who can restore an announcement get the list.
export async function listWithdrawnAnnouncements(language: Language, viewer: GroupViewer): Promise<WithdrawnAnnouncement[]> {
  const params: unknown[] = [];
  const { rows } = await getDatabasePool().query<Omit<WithdrawnAnnouncement, 'audience'> & { audience: StoredGroupTag[] }>(
    `SELECT n.id::text AS id, n.title, n.author_id::text AS "authorId", a.nickname AS "authorName", n.withdrawn_at AS "withdrawnAt",
            ${announcementAudienceSql('n.id')} AS audience
     FROM announcements n JOIN accounts a ON a.id = n.author_id
     WHERE n.withdrawn_at IS NOT NULL AND ${visibleAnnouncementSql(viewer, 'n', params)}
     ORDER BY n.withdrawn_at DESC, n.id DESC`, params,
  );
  return rows.map((row) => ({ ...row, audience: labelGroupTags(language, row.audience) }));
}

type AdminAnnouncementRow = {
  id: string; title: string; authorName: string; updatedAt: Date; withdrawn: boolean; audience: GroupTagData[];
};

const adminAnnouncementsPerPage = 50;

export type AdminAnnouncementStatus = 'active' | 'withdrawn';

// One page of the announcements of a status, newest first, and the mark of the following one (null at the end).
// `after` is such a mark; a mark that is not one of ours gives 'invalid-mark'.
export type AdminAnnouncementPage = { rows: AdminAnnouncementRow[]; next: string | null };

function decodeMark(text: string): { createdAt: string; id: string } | null {
  const parts = decodePageMark(text, 2);
  if (!parts) return null;
  const [createdAt, id] = parts;
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(createdAt) || !isEntityId(id)) return null;
  return { createdAt, id };
}

// Only for admins, who see every announcement. Keyset on the creation time, so that a page is neither skipped nor
// repeated when announcements are added or removed between two requests.
export async function listAnnouncementsForAdmin(
  language: Language, status: AdminAnnouncementStatus, after: string | null = null,
): Promise<AdminAnnouncementPage | 'invalid-mark'> {
  const mark = after === null ? null : decodeMark(after);
  if (after !== null && !mark) return 'invalid-mark';
  const params: unknown[] = [];
  const { rows } = await getDatabasePool().query<Omit<AdminAnnouncementRow, 'audience'> & { audience: StoredGroupTag[]; mark: string }>(
    `SELECT n.id::text AS id, n.title, a.nickname AS "authorName", n.updated_at AS "updatedAt", n.withdrawn_at IS NOT NULL AS withdrawn,
            ${announcementAudienceSql('n.id')} AS audience, ${utcTimestamp('n.created_at')} AS mark
     FROM announcements n JOIN accounts a ON a.id = n.author_id
     WHERE n.withdrawn_at IS ${status === 'withdrawn' ? 'NOT NULL' : 'NULL'}
       ${mark ? `AND (n.created_at, n.id) < ($${params.push(mark.createdAt)}::timestamptz, $${params.push(mark.id)}::bigint)` : ''}
     ORDER BY n.created_at DESC, n.id DESC LIMIT ${adminAnnouncementsPerPage + 1}`, params,
  );
  const shown = rows.slice(0, adminAnnouncementsPerPage);
  const last = shown.at(-1);
  return {
    rows: shown.map(({ mark, ...row }) => (void mark, { ...row, audience: labelGroupTags(language, row.audience) })),
    next: rows.length > adminAnnouncementsPerPage && last ? encodePageMark([last.mark, last.id]) : null,
  };
}

// What the administration shows when it opens: the first page of each status and how many there are in all.
export async function loadAdminAnnouncements(language: Language) {
  const [active, withdrawn, counts] = await Promise.all([
    listAnnouncementsForAdmin(language, 'active'), listAnnouncementsForAdmin(language, 'withdrawn'), countAnnouncementsForAdmin(),
  ]);
  // Without a mark there is nothing to reject.
  if (active === 'invalid-mark' || withdrawn === 'invalid-mark') throw new Error('The first page of announcements has no mark.');
  return { active, withdrawn, counts };
}

// How many announcements there are of each status, for the headings.
async function countAnnouncementsForAdmin(): Promise<Record<AdminAnnouncementStatus, number>> {
  const { rows: [row] } = await getDatabasePool().query<Record<AdminAnnouncementStatus, number>>(
    `SELECT count(*) FILTER (WHERE withdrawn_at IS NULL)::int AS active,
            count(*) FILTER (WHERE withdrawn_at IS NOT NULL)::int AS withdrawn FROM announcements`,
  );
  return row!;
}

export async function deleteAnnouncement(account: Actor, announcementId: string): Promise<'forbidden' | 'not-found' | 'deleted'> {
  if (!canDeleteAnnouncement(account)) return 'forbidden';
  if (!isEntityId(announcementId)) return 'not-found';
  const deleted = await inTransaction(async (client) => {
    const { rows: [announcement] } = await client.query<{ title: string }>(
      'DELETE FROM announcements WHERE id = $1 RETURNING title', [announcementId],
    );
    if (!announcement) return false;
    await recordAdminEvent(client, account, {
      action: 'announcement.deleted', target: { id: announcementId, name: announcement.title },
    });
    return true;
  });
  if (!deleted) return 'not-found';
  announcementsChanged();
  return 'deleted';
}

// Withdrawing keeps the announcement and its address; only the home page and the overview stop showing it. Repeating either direction is harmless.
export async function setAnnouncementWithdrawn(
  account: Actor, announcementId: string, withdrawn: boolean,
): Promise<'forbidden' | 'not-found' | 'saved'> {
  if (!(await readAnnouncementForEditor(account, announcementId))) return 'not-found';
  if (!canEditAnnouncement(account)) return 'forbidden';
  const found = await inTransaction(async (client) => {
    const { rows: [announcement] } = await client.query<{ title: string; withdrawn: boolean }>(
      'SELECT title, withdrawn_at IS NOT NULL AS withdrawn FROM announcements WHERE id = $1 FOR NO KEY UPDATE', [announcementId],
    );
    if (!announcement) return false;
    if (announcement.withdrawn === withdrawn) return true;
    await client.query(
      'UPDATE announcements SET withdrawn_at = CASE WHEN $2::boolean THEN CURRENT_TIMESTAMP END WHERE id = $1',
      [announcementId, withdrawn],
    );
    await recordAdminEvent(client, account, {
      action: withdrawn ? 'announcement.withdrawn' : 'announcement.restored',
      target: { id: announcementId, name: announcement.title },
    });
    return true;
  });
  if (!found) return 'not-found';
  announcementsChanged();
  return 'saved';
}

// Ends the poll of an announcement now. An ended poll stays as it is, so repeating this is harmless. Ending it changes
// what the editor holds, so it counts as a new version; `version` is set only when this call did that.
export async function closePoll(
  account: Actor, announcementId: string,
): Promise<'forbidden' | 'not-found' | { endsAt: string; version?: number }> {
  if (!(await readAnnouncementForEditor(account, announcementId))) return 'not-found';
  if (!canEditAnnouncement(account)) return 'forbidden';
  return inTransaction(async (client) => {
    // The announcement is locked before its poll, in the order a save takes them.
    await client.query('SELECT 1 FROM announcements WHERE id = $1 FOR NO KEY UPDATE', [announcementId]);
    const ended = await client.query(
      `UPDATE announcement_polls SET ends_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE announcement_id = $1 AND (ends_at IS NULL OR ends_at > CURRENT_TIMESTAMP)`, [announcementId],
    );
    const { rows: [changed] } = ended.rowCount ? await client.query<{ version: number }>(
      `UPDATE announcements SET version = version + 1, updated_at = CURRENT_TIMESTAMP, updated_by = $2
       WHERE id = $1 RETURNING version`, [announcementId, String(account.id)],
    ) : { rows: [] };
    const { rows: [poll] } = await client.query<{ endsAt: Date }>(
      'SELECT ends_at AS "endsAt" FROM announcement_polls WHERE announcement_id = $1', [announcementId],
    );
    // The end as the editor shows it, to the minute.
    return poll ? { endsAt: toBerlinLocalInput(poll.endsAt), version: changed?.version } : 'not-found';
  });
}
