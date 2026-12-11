import { FeatureOffPage, featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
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
import { currentLanguage, currentTexts } from '@/app/language-http';

export async function generateMetadata(): Promise<Metadata> {
  if (!await isFeatureEnabled('announcements')) return featureOffMetadata();
  const account = await currentAccount();
  return { title: account && !canEditAnnouncement(account) ? await forbiddenTitle() : (await currentTexts()).content.announcements.withdrawnTitle };
}

export default async function Page() {
  if (!await isFeatureEnabled('announcements')) return <FeatureOffPage />;
  const account = await requireAccount();
  if (!canEditAnnouncement(account)) forbidden();
  const language = await currentLanguage();
  const texts = (await currentTexts()).content.announcements;
  const announcements = await listWithdrawnAnnouncements(language, account).catch((error: unknown) => {
    console.error('Could not load the withdrawn announcements:', error);
    return null;
  });
  return (
    <SiteShell page="announcements" user={headerUserOf(account)} partyName={await readPartyName()} navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <ViewHeader title={texts.withdrawnTitle}
          crumbs={[{ label: texts.title, href: '/announcements' }, { label: texts.withdrawnLink }]} />
        <WithdrawnAnnouncements announcements={announcements && announcements.map(({ id, title, authorId, authorName, withdrawnAt, audience }) => ({
          id, title, authorId, authorName, audience, withdrawnAt: withdrawnAt.toISOString(), withdrawnTime: formatExactTime(language, withdrawnAt),
        }))} />
      </main>
    </SiteShell>
  );
}
