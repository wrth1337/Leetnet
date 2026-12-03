import type { Metadata } from 'next';
import { headerUserOf } from '@/app/header-user';
import { requireAccount } from '@/app/auth-http';
import { isAdmin } from '@/domain/permissions';
import { isBuiltInAdmin } from '@/server/accounts/settings';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { AccountPage } from '@/ui/account-page';
import { SiteShell } from '@/ui/components/site-shell';

export const metadata: Metadata = { title: 'Mein Konto' };

export default async function Page({ searchParams }: {
  searchParams: Promise<{ logout?: string | string[] }>;
}) {
  const account = await requireAccount();
  const { logout } = await searchParams;
  const partyName = await readPartyName();
  return (
    <SiteShell page="account" user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages()}>
      <AccountPage
        accountId={account.id}
        nickname={account.nickname}
        nicknameLocked={await isBuiltInAdmin(account.id)}
        skin={account.skin}
        firstName={account.firstName}
        lastName={account.lastName}
        groups={account.groups.map((group) => group.name)}
        isAdmin={isAdmin(account)}
        logoutFailed={logout === 'failed'}
      />
    </SiteShell>
  );
}
