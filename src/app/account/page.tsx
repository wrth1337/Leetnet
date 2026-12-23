import type { Metadata } from 'next';
import { currentLanguage, currentTexts } from '@/app/language-http';
import { headerUserOf } from '@/app/header-user';
import { requireAccount } from '@/app/auth-http';
import { labelGroups } from '@/domain/group-name';
import { isAdmin } from '@/domain/permissions';
import { readSeat } from '@/server/accounts/seat';
import { isBuiltInAdmin } from '@/server/accounts/settings';
import { readPartyName } from '@/server/party-name';
import { isFeatureEnabled, isPartEnabled } from '@/server/features';
import { listNavigationPages } from '@/server/pages';
import { AccountPage } from '@/ui/account-page';
import { SiteShell } from '@/ui/components/site-shell';

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await currentTexts()).account.title });

export default async function Page({ searchParams }: {
  searchParams: Promise<{ logout?: string | string[] }>;
}) {
  const account = await requireAccount();
  const { logout } = await searchParams;
  const partyName = await readPartyName();
  const language = await currentLanguage();
  return (
    <SiteShell page="account" user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages(account)}>
      <AccountPage
        accountId={account.id}
        nickname={account.nickname}
        nicknameLocked={await isBuiltInAdmin(account.id)}
        seat={await readSeat(account.id)}
        skin={account.skin}
        notificationSound={account.notificationSound}
        firstName={account.firstName}
        lastName={account.lastName}
        groups={labelGroups(language, account.groups).map(({ name, color }) => ({ name, color }))}
        isAdmin={isAdmin(account)}
        logoutFailed={logout === 'failed'}
        notifies={await isPartEnabled('notifications')}
        showOnlineStatus={await isFeatureEnabled('presence') ? account.showOnlineStatus : null}
      />
    </SiteShell>
  );
}
