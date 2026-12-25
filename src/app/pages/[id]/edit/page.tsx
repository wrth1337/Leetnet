import { FeatureOffPage, featureOffMetadata } from '@/app/feature-off';
import { currentLanguage, currentTexts } from '@/app/language-http';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { cache } from 'react';
import { headerUserOf } from '@/app/header-user';
import { forbidden, notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { forbiddenTitle, notFoundTitle } from '@/app/status-titles';
import { canEditPage } from '@/domain/pages';
import { readPartyName } from '@/server/party-name';
import { listGroupTags } from '@/server/groups';
import { listNavigationPages, readPageForEditor } from '@/server/pages';
import { SiteShell } from '@/ui/components/site-shell';
import { ContentEditor } from '@/ui/content-editor';

const loadPage = cache(async (id: string) => {
  const account = await currentAccount();
  return account ? readPageForEditor(account, id) : null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!await isFeatureEnabled('pages')) return featureOffMetadata();
  const account = await currentAccount();
  if (!account) return {};
  const page = await loadPage((await params).id);
  if (!page) return { title: await notFoundTitle() };
  return { title: canEditPage(account, page) ? (await currentTexts()).content.pages.editTitle : await forbiddenTitle() };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!await isFeatureEnabled('pages')) return <FeatureOffPage />;
  const account = await requireAccount();
  const page = await loadPage((await params).id);
  if (!page) notFound();
  if (!canEditPage(account, page)) forbidden();
  const partyName = await readPartyName();
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <ContentEditor kind="page" content={{ id: page.id, title: page.title, body: page.body, images: page.images }}
          readers={{ groups: await listGroupTags(await currentLanguage()), selected: page.readerGroupIds }} />
      </main>
    </SiteShell>
  );
}
