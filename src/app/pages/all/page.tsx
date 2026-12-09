import type { Metadata } from 'next';
import { requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { formatDay } from '@/domain/time-format';
import { listAllPages, listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { SiteShell } from '@/ui/components/site-shell';
import { ViewHeader } from '@/ui/components/view-header';
import { PageList } from '@/ui/page-list';

export const metadata: Metadata = { title: 'Alle Seiten' };

export default async function Page() {
  const account = await requireAccount();
  const pages = await listAllPages(account.id).catch((error: unknown) => {
    console.error('Could not load the page list:', error);
    return null;
  });
  return (
    <SiteShell user={headerUserOf(account)} partyName={await readPartyName()} navigation={await listNavigationPages()}>
      <main className="view" id="start" tabIndex={-1}>
        <ViewHeader title="Alle Seiten" />
        <PageList pages={pages && pages.map(({ id, title, authorName, own, updatedAt }) => ({
          id, title, authorName, own, updatedAt: updatedAt.toISOString(), updatedDay: formatDay(updatedAt),
        }))} />
      </main>
    </SiteShell>
  );
}
