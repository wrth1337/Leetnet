import { isEntityId } from './entity-id';
import { adminDashboardAction, canPerformGlobalAction } from './permissions';

export const publishAnnouncementAction = 'announcements.publish';

type Actor = Parameters<typeof canPerformGlobalAction>[0];

export function canCreateAnnouncement(account: Actor | null | undefined): boolean {
  return canPerformGlobalAction(account, publishAnnouncementAction);
}

// An announcement belongs to the group holding the announcement right, so that right alone covers
// editing and withdrawing every announcement, whoever wrote it. The page right never covers announcements.
export function canEditAnnouncement(account: Actor | null | undefined): boolean {
  return canCreateAnnouncement(account);
}

// Deleting is an admin action: the announcement right covers publishing, editing and withdrawing, never removal.
export function canDeleteAnnouncement(account: Actor | null | undefined): boolean {
  return canPerformGlobalAction(account, adminDashboardAction);
}

// How many announcements the overview shows at once.
export const announcementsPerLoad = 20;

// Where the next part of the overview begins: after the announcement published at this moment with this id.
// The moment is in microseconds since 1970, as precise as PostgreSQL stores it.
export type AnnouncementCursor = { micros: string; id: string };

export const formatAnnouncementCursor = ({ micros, id }: AnnouncementCursor) => `${micros}.${id}`;

export function parseAnnouncementCursor(value: unknown): AnnouncementCursor | null {
  if (typeof value !== 'string') return null;
  const [micros = '', id = '', ...rest] = value.split('.');
  // 16 digits reach beyond the year 2200 and stay exact when PostgreSQL multiplies them into an interval.
  return rest.length === 0 && /^[1-9]\d{0,15}$/.test(micros) && isEntityId(id) ? { micros, id } : null;
}
