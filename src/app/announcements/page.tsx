import type { Metadata } from 'next';
import { requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { announcementsPerLoad, canCreateAnnouncement, canEditAnnouncement } from '@/domain/announcements';
import { listActiveAnnouncements } from '@/server/announcements';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { AnnouncementOverview } from '@/ui/announcements/announcement-overview';
import { ButtonLink } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { SiteShell } from '@/ui/components/site-shell';
import { ViewHeader } from '@/ui/components/view-header';
import { RetryButton } from '@/ui/home/retry-button';
import { ArchiveIcon, PlusIcon } from '@/ui/icons';

export const metadata: Metadata = { title: 'Ankündigungen' };

export default async function Page() {
  const account = await requireAccount();
  const list = await listActiveAnnouncements(announcementsPerLoad).catch((error: unknown) => {
    console.error('Could not load the announcements:', error);
    return null;
  });
  const write = canCreateAnnouncement(account) && <ButtonLink variant="primary" href="/announcements/new"><PlusIcon />Ankündigung verfassen</ButtonLink>;
  return (
    <SiteShell page="announcements" user={headerUserOf(account)} partyName={await readPartyName()} navigation={await listNavigationPages()}>
      <main className="view" id="start" tabIndex={-1}>
        <ViewHeader title="Ankündigungen" action={write || undefined} />
        {list === null && <EmptyState kind="error" action={<RetryButton />}>Die Ankündigungen konnten nicht geladen werden.</EmptyState>}
        {list?.announcements.length === 0 && <EmptyState>Keine aktuellen Ankündigungen.</EmptyState>}
        {list && list.announcements.length > 0 && <AnnouncementOverview initial={list} />}
        {canEditAnnouncement(account) && (
          <div className="announcement-links">
            <ButtonLink variant="ghost" size="sm" href="/announcements/withdrawn"><ArchiveIcon />Zurückgenommene</ButtonLink>
          </div>
        )}
      </main>
    </SiteShell>
  );
}
