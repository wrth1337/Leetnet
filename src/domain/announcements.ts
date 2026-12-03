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
