export const adminDashboardAction = 'admin.dashboard.view';

type AccountPermissions = {
  groups: readonly { isAdminGroup: boolean; grantedActions: readonly string[] }[];
};

// Membership in the default group "Admin" is the only source of admin status.
export function isAdmin(account: { groups: readonly { isAdminGroup: boolean }[] } | null | undefined): boolean {
  return account?.groups.some((group) => group.isAdminGroup === true) ?? false;
}

// Admins hold every global action, including those of features added later.
export function canPerformGlobalAction(
  account: AccountPermissions | null | undefined,
  action: string,
): boolean {
  if (!account) return false;
  if (isAdmin(account)) return true;
  if (action === adminDashboardAction) return false;
  return account.groups.some((group) => group.grantedActions.includes(action));
}
