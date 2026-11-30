import { requireAccount } from '@/app/auth-http';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { readPartyName } from '@/server/party-name';
import { AccountPage } from '@/ui/account-page';
import { SiteShell } from '@/ui/components/site-shell';

export default async function Page({ searchParams }: {
  searchParams: Promise<{ logout?: string | string[]; admin?: string | string[] }>;
}) {
  const account = await requireAccount();
  const { logout, admin } = await searchParams;
  const partyName = await readPartyName();
  return (
    <SiteShell page="account" signedIn showAdmin={canPerformGlobalAction(account, adminDashboardAction)} partyName={partyName}>
      <AccountPage
        nickname={account.nickname}
        fullName={`${account.firstName} ${account.lastName}`}
        groups={account.groups.map((group) => group.name)}
        logoutFailed={logout === 'failed'}
        adminAccessDenied={admin === 'forbidden'}
      />
    </SiteShell>
  );
}
