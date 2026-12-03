import type { Metadata } from 'next';
import { requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { formatDay } from '@/domain/time-format';
import { listAllPages, listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { SiteShell } from '@/ui/components/site-shell';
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
      <main className="page-view" id="start" tabIndex={-1}>
        <div className="page-view-column">
          <header className="page-view-header">
            <div className="page-view-title"><h1>Alle Seiten</h1></div>
          </header>
          <PageList pages={pages && pages.map(({ id, title, authorName, own, updatedAt }) => ({
            id, title, authorName, own, updatedAt: updatedAt.toISOString(), updatedDay: formatDay(updatedAt),
          }))} />
        </div>
      </main>
    </SiteShell>
  );
}
