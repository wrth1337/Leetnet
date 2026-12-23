import 'server-only';
import { audienceFilter, type GroupViewer } from '@/domain/audience';
import { defaultNameSql } from './groups';

// The one place that decides in SQL who an announcement in the table `announcement` is for; every query that hands out
// announcement titles, texts, comments or counts filters with it. The functions append their parameters to `params`.

// Addressed to one of these groups: no row means everyone.
const addressedSql = (announcement: string, groups: string) => `(
  NOT EXISTS (SELECT 1 FROM announcement_audience x WHERE x.announcement_id = ${announcement}.id)
  OR EXISTS (SELECT 1 FROM announcement_audience x WHERE x.announcement_id = ${announcement}.id AND x.group_id = ANY(${groups})))`;

// May see it: admins, the author and whoever it is addressed to.
export function visibleAnnouncementSql(viewer: GroupViewer, announcement: string, params: unknown[]): string {
  const filter = audienceFilter(viewer);
  if (filter.all) return 'TRUE';
  const account = `$${params.push(filter.accountId)}::bigint`;
  const groups = `$${params.push(filter.groupIds)}::bigint[]`;
  return `(${announcement}.author_id = ${account} OR ${addressedSql(announcement, groups)})`;
}

// Notifies this viewer: published, by somebody else and addressed to them. Admins see every announcement but are only
// notified of those addressed to them.
export function notifyingAnnouncementSql(viewer: GroupViewer, announcement: string, params: unknown[]): string {
  const account = `$${params.push(String(viewer.id))}::bigint`;
  const groups = `$${params.push(viewer.groups.map((group) => String(group.id)))}::bigint[]`;
  return `(${announcement}.withdrawn_at IS NULL AND ${announcement}.author_id <> ${account}
    AND ${addressedSql(announcement, groups)})`;
}

// Addressed to nobody in particular, so it may be shown where no viewer is known, such as on the projector.
export const publicAnnouncementSql = (announcement: string) =>
  `NOT EXISTS (SELECT 1 FROM announcement_audience x WHERE x.announcement_id = ${announcement}.id)`;

// The groups an announcement is addressed to, for showing them; empty for one addressed to everyone.
export const announcementAudienceSql = (announcementId: string) => `COALESCE((
  SELECT json_agg(json_build_object('id', g.id::text, 'name', g.name, 'color', g.color, 'defaultName', ${defaultNameSql('g.id', 'g.default_name')}) ORDER BY lower(g.name), g.id)
  FROM announcement_audience aa JOIN groups g ON g.id = aa.group_id WHERE aa.announcement_id = ${announcementId}), '[]')`;
