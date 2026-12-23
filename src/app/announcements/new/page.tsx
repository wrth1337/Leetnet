import { FeatureOffPage, featureOffMetadata } from '@/app/feature-off';
import { currentLanguage, currentTexts } from '@/app/language-http';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { headerUserOf } from '@/app/header-user';
import { forbidden } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { forbiddenTitle } from '@/app/status-titles';
import { canCreateAnnouncement } from '@/domain/announcements';
import { listGroupTags } from '@/server/groups';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { SiteShell } from '@/ui/components/site-shell';
import { pollSectionForEditor } from '@/server/polls';
import { ContentEditor } from '@/ui/content-editor';

export async function generateMetadata(): Promise<Metadata> {
  if (!await isFeatureEnabled('announcements')) return featureOffMetadata();
  const account = await currentAccount();
  return { title: account && !canCreateAnnouncement(account) ? await forbiddenTitle() : (await currentTexts()).content.announcements.newTitle };
}

export default async function Page() {
  if (!await isFeatureEnabled('announcements')) return <FeatureOffPage />;
  const account = await requireAccount();
  if (!canCreateAnnouncement(account)) forbidden();
  const partyName = await readPartyName();
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <ContentEditor kind="announcement" readers={{ groups: await listGroupTags(await currentLanguage()), selected: [] }} poll={await pollSectionForEditor(null)} />
      </main>
    </SiteShell>
  );
}
