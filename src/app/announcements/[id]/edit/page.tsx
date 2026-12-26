import { FeatureOffPage, featureOffMetadata } from '@/app/feature-off';
import { currentLanguage, currentTexts } from '@/app/language-http';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { cache } from 'react';
import { headerUserOf } from '@/app/header-user';
import { forbidden, notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { forbiddenTitle, notFoundTitle } from '@/app/status-titles';
import { canEditAnnouncement } from '@/domain/announcements';
import { readAnnouncementForEditor } from '@/server/announcements';
import { listGroupTags } from '@/server/groups';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { SiteShell } from '@/ui/components/site-shell';
import { pollSectionForEditor } from '@/server/polls';
import { ContentEditor } from '@/ui/content-editor';

const loadAnnouncement = cache(async (id: string) => {
  const account = await currentAccount();
  return account ? readAnnouncementForEditor(account, id) : null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!await isFeatureEnabled('announcements')) return featureOffMetadata();
  const account = await currentAccount();
  if (!account) return {};
  if (!canEditAnnouncement(account)) return { title: await forbiddenTitle() };
  return { title: await loadAnnouncement((await params).id) ? (await currentTexts()).content.announcements.editTitle : await notFoundTitle() };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!await isFeatureEnabled('announcements')) return <FeatureOffPage />;
  const account = await requireAccount();
  if (!canEditAnnouncement(account)) forbidden();
  const announcement = await loadAnnouncement((await params).id);
  if (!announcement) notFound();
  const partyName = await readPartyName();
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <ContentEditor kind="announcement" content={{ id: announcement.id, title: announcement.title, body: announcement.body, version: announcement.version }}
          readers={{ groups: await listGroupTags(await currentLanguage()), selected: announcement.audienceGroupIds }} poll={await pollSectionForEditor(announcement.id)} />
      </main>
    </SiteShell>
  );
}
