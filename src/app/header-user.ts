import { initialsOf } from '@/domain/initials';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import type { readSession } from '@/server/accounts/sessions';
import type { HeaderUser } from '@/ui/components/user-menu';

type SessionAccount = Awaited<ReturnType<typeof readSession>>;

export function headerUserOf(account: SessionAccount | undefined): HeaderUser | null {
  if (!account) return null;
  return {
    nickname: account.nickname,
    initials: initialsOf(account.firstName, account.lastName, account.nickname),
    isAdmin: canPerformGlobalAction(account, adminDashboardAction),
  };
}
