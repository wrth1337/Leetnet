import type { Metadata } from 'next';
import { forbidden } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { forbiddenTitle } from '@/app/status-titles';
import { canEditAnnouncement } from '@/domain/announcements';
import { formatExactTime } from '@/domain/time-format';
import { listWithdrawnAnnouncements } from '@/server/announcements';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { SiteShell } from '@/ui/components/site-shell';
import { WithdrawnAnnouncements } from '@/ui/withdrawn-announcements';

export async function generateMetadata(): Promise<Metadata> {
  const account = await currentAccount();
  return { title: account && !canEditAnnouncement(account) ? forbiddenTitle : 'Zurückgenommene Ankündigungen' };
}

export default async function Page() {
  const account = await requireAccount();
  if (!canEditAnnouncement(account)) forbidden();
  const announcements = await listWithdrawnAnnouncements().catch((error: unknown) => {
    console.error('Could not load the withdrawn announcements:', error);
    return null;
  });
  return (
    <SiteShell user={headerUserOf(account)} partyName={await readPartyName()} navigation={await listNavigationPages()}>
      <main className="page-view" id="start" tabIndex={-1}>
        <div className="page-view-column">
          <header className="page-view-header">
            <div className="page-view-title"><h1>Zurückgenommene Ankündigungen</h1></div>
          </header>
          <WithdrawnAnnouncements announcements={announcements && announcements.map(({ id, title, authorName, withdrawnAt }) => ({
            id, title, authorName, withdrawnAt: withdrawnAt.toISOString(), withdrawnTime: formatExactTime(withdrawnAt),
          }))} />
        </div>
      </main>
    </SiteShell>
  );
}
