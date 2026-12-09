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

const loadPage = cache(readPage);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!await currentAccount()) return {};
  return { title: (await loadPage((await params).id))?.title ?? notFoundTitle };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const account = await requireAccount();
  const page = await loadPage((await params).id);
  if (!page) notFound();
  const showAdmin = canPerformGlobalAction(account, adminDashboardAction);
  const partyName = await readPartyName();
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName}
      navigation={await listNavigationPages()} currentPageId={page.id}>
      <main className="view" id="start" tabIndex={-1}>
        <article className="view-article" aria-labelledby="content-title">
          <ViewHeader
            crumbs={page.parent ? [{ label: 'Startseite', href: '/' }, { label: page.parent.title, href: `/pages/${page.parent.id}` }, { label: page.title }] : undefined}
            title={page.title} titleId="content-title"
            action={canEditPage(account, page) && (
              <ButtonLink size="sm" href={showAdmin ? `/admin/pages/${page.id}/edit` : `/pages/${page.id}/edit`}>Bearbeiten</ButtonLink>
            )}>
            <p className="content-meta">
              Zuletzt geändert am <time dateTime={page.updatedAt.toISOString()}>{formatLongDay(page.updatedAt)}</time> · Autor: {page.authorName}
            </p>
          </ViewHeader>
          <div className="content-body"><Markdown source={page.body} /></div>
        </article>
      </main>
    </SiteShell>
  );
}
