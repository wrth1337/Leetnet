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
import { ViewHeader } from '@/ui/components/view-header';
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
    <SiteShell page="announcements" user={headerUserOf(account)} partyName={await readPartyName()} navigation={await listNavigationPages()}>
      <main className="view" id="start" tabIndex={-1}>
        <ViewHeader title="Zurückgenommene Ankündigungen"
          crumbs={[{ label: 'Ankündigungen', href: '/announcements' }, { label: 'Zurückgenommene' }]} />
        <WithdrawnAnnouncements announcements={announcements && announcements.map(({ id, title, authorId, authorName, withdrawnAt }) => ({
          id, title, authorId, authorName, withdrawnAt: withdrawnAt.toISOString(), withdrawnTime: formatExactTime(withdrawnAt),
        }))} />
      </main>
    </SiteShell>
  );
}
