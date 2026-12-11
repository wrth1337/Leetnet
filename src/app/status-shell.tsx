import type { ReactNode } from 'react';
import { currentAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { SiteShell } from '@/ui/components/site-shell';

// The usual header around a status page. Both queries handle their own failures.
export async function StatusShell({ children }: { children: ReactNode }) {
  const account = await currentAccount();
  const [partyName, navigation] = await Promise.all([readPartyName(), account ? listNavigationPages(account) : []]);
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName} navigation={navigation}>
      {children}
    </SiteShell>
  );
}
