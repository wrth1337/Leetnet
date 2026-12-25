import { FeatureOffPage, featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { cache } from 'react';
import { headerUserOf } from '@/app/header-user';
import { notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { notFoundTitle } from '@/app/status-titles';
import { canEditPage } from '@/domain/pages';
import { formatLongDay } from '@/domain/time-format';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages, readPage } from '@/server/pages';
import { Markdown } from '@/ui/markdown';
import { SiteShell } from '@/ui/components/site-shell';
import { ButtonLink } from '@/ui/components/button';
import { ViewHeader } from '@/ui/components/view-header';
import { PageReaders } from '@/ui/page-readers';
import { currentLanguage, currentTexts } from '@/app/language-http';

const loadPage = cache(async (id: string) => {
  const account = await currentAccount();
  return account ? readPage(await currentLanguage(), account, id) : null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!await isFeatureEnabled('pages')) return featureOffMetadata();
  if (!await currentAccount()) return {};
  return { title: (await loadPage((await params).id))?.title ?? await notFoundTitle() };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!await isFeatureEnabled('pages')) return <FeatureOffPage />;
  const account = await requireAccount();
  const page = await loadPage((await params).id);
  if (!page) notFound();
  const showAdmin = canPerformGlobalAction(account, adminDashboardAction);
  const partyName = await readPartyName();
  const language = await currentLanguage();
  const texts = (await currentTexts()).content.pages;
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName}
      navigation={await listNavigationPages(account)} currentPageId={page.id}>
      <main className="view" id="start" tabIndex={-1}>
        <article className="view-article" aria-labelledby="content-title">
          <ViewHeader
            crumbs={page.parent ? [{ label: texts.home, href: '/' }, { label: page.parent.title, href: `/pages/${page.parent.id}` }, { label: page.title }] : undefined}
            title={page.title} titleId="content-title"
            action={canEditPage(account, page) && (
              <ButtonLink size="sm" href={showAdmin ? `/admin/pages/${page.id}/edit` : `/pages/${page.id}/edit`}>{texts.edit}</ButtonLink>
            )}>
            <p className="content-meta">
              {texts.lastChanged} <time dateTime={page.updatedAt.toISOString()}>{formatLongDay(language, page.updatedAt)}</time> · {texts.author} {page.authorName}
            </p>
            <PageReaders readers={page.readers} />
          </ViewHeader>
          <div className="content-body"><Markdown source={page.body} images={page.images} /></div>
        </article>
      </main>
    </SiteShell>
  );
}
