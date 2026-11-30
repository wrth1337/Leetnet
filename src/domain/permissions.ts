export const adminDashboardAction = 'admin.dashboard.view';

type AccountPermissions = {
  isAdmin: boolean;
  groups: readonly { grantedActions: readonly string[] }[];
};

export function canPerformGlobalAction(
  account: AccountPermissions | null | undefined,
  action: string,
): boolean {
  if (!account) return false;
  if (action === adminDashboardAction) return account.isAdmin;
  return account.groups.some((group) => group.grantedActions.includes(action));
}
