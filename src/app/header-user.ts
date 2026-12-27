import { componentGalleryEnabled } from '@/app/admin/component-gallery';
import { initialsOf } from '@/domain/initials';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { canViewScreen } from '@/domain/screen';
import type { readSession } from '@/server/accounts/sessions';
import { httpsEnabled } from '@/server/environment';
import type { HeaderUser } from '@/ui/components/user-menu';

type SessionAccount = Awaited<ReturnType<typeof readSession>>;

export function headerUserOf(account: SessionAccount | undefined): HeaderUser | null {
  if (!account) return null;
  const isAdmin = canPerformGlobalAction(account, adminDashboardAction);
  return {
    id: String(account.id),
    nickname: account.nickname,
    fullName: `${account.firstName ?? ''} ${account.lastName ?? ''}`.trim(),
    initials: initialsOf(account.firstName, account.lastName, account.nickname),
    isAdmin,
    componentGallery: isAdmin && componentGalleryEnabled(),
    screen: canViewScreen(account),
    certificateHelp: httpsEnabled(),
  };
}
