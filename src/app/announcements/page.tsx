import { FeatureOffPage } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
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
import { currentLanguage, currentTexts } from '@/app/language-http';

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await currentTexts()).content.announcements.title });

export default async function Page() {
  if (!await isFeatureEnabled('announcements')) return <FeatureOffPage />;
  const account = await requireAccount();
  const texts = (await currentTexts()).content.announcements;
  const list = await listActiveAnnouncements(await currentLanguage(), account, announcementsPerLoad).catch((error: unknown) => {
    console.error('Could not load the announcements:', error);
    return null;
  });
  const write = canCreateAnnouncement(account) && <ButtonLink variant="primary" href="/announcements/new"><PlusIcon />{texts.compose}</ButtonLink>;
  return (
    <SiteShell page="announcements" user={headerUserOf(account)} partyName={await readPartyName()} navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <ViewHeader title={texts.title} action={write || undefined} />
        {list === null && <EmptyState kind="error" action={<RetryButton />}>{texts.loadFailed}</EmptyState>}
        {list?.announcements.length === 0 && <EmptyState title={texts.emptyTitle} action={write || undefined}>{texts.empty}</EmptyState>}
        {list && list.announcements.length > 0 && <AnnouncementOverview initial={list} />}
        {canEditAnnouncement(account) && (
          <div className="announcement-links">
            <ButtonLink variant="ghost" size="sm" href="/announcements/withdrawn"><ArchiveIcon />{texts.withdrawnLink}</ButtonLink>
          </div>
        )}
      </main>
    </SiteShell>
  );
}
