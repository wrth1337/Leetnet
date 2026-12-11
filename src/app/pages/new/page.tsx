import { FeatureOffPage, featureOffMetadata } from '@/app/feature-off';
import { currentLanguage, currentTexts } from '@/app/language-http';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { headerUserOf } from '@/app/header-user';
import { forbidden } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { forbiddenTitle } from '@/app/status-titles';
import { canCreatePage } from '@/domain/pages';
import { readPartyName } from '@/server/party-name';
import { listGroupTags } from '@/server/groups';
import { listNavigationPages } from '@/server/pages';
import { SiteShell } from '@/ui/components/site-shell';
import { ContentEditor } from '@/ui/content-editor';

export async function generateMetadata(): Promise<Metadata> {
  if (!await isFeatureEnabled('pages')) return featureOffMetadata();
  const account = await currentAccount();
  return { title: account && !canCreatePage(account) ? await forbiddenTitle() : (await currentTexts()).content.pages.newTitle };
}

export default async function Page() {
  if (!await isFeatureEnabled('pages')) return <FeatureOffPage />;
  const account = await requireAccount();
  if (!canCreatePage(account)) forbidden();
  const partyName = await readPartyName();
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <ContentEditor kind="page" readers={{ groups: await listGroupTags(await currentLanguage()), selected: [] }} />
      </main>
    </SiteShell>
  );
}
