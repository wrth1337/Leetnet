import { adminDashboardAction, canPerformGlobalAction } from './permissions';

export const publishPageAction = 'pages.publish';

type Actor = Parameters<typeof canPerformGlobalAction>[0] & { id: number | string };

export function canCreatePage(account: Actor | null | undefined): boolean {
  return canPerformGlobalAction(account, publishPageAction);
}

// Admins may edit and delete every page (deleting has no other path: the publish right never covers it).
// Other editors need the publish right and authorship, so a right alone never covers other authors' pages.
export function canManageAllPages(account: Actor | null | undefined): boolean {
  return canPerformGlobalAction(account, adminDashboardAction);
}

export function canEditPage(account: Actor | null | undefined, page: { authorId: number | string }): boolean {
  if (account == null) return false;
  if (canManageAllPages(account)) return true;
  return canCreatePage(account) && String(account.id) === String(page.authorId);
}
