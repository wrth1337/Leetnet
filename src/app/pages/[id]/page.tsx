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
      <main className="page-view" id="start" tabIndex={-1}>
        <div className="page-view-column">
          {page.parent && (
            <nav className="breadcrumb" aria-label="Brotkrumenpfad">
              <ol>
                <li><a href="/">Startseite</a></li>
                <li><a href={`/pages/${page.parent.id}`}>{page.parent.title}</a></li>
                <li aria-current="page">{page.title}</li>
              </ol>
            </nav>
          )}
          <article aria-labelledby="content-title">
            <header className="page-view-header">
              <div className="page-view-title">
                <h1 id="content-title">{page.title}</h1>
                {canEditPage(account, page) && (
                  <a className="button button-small" href={showAdmin ? `/admin/pages/${page.id}/edit` : `/pages/${page.id}/edit`}>Bearbeiten</a>
                )}
              </div>
              <p className="content-meta">
                Zuletzt geändert am <time dateTime={page.updatedAt.toISOString()}>{formatLongDay(page.updatedAt)}</time> · Autor: {page.authorName}
              </p>
            </header>
            <div className="content-body"><Markdown source={page.body} /></div>
          </article>
        </div>
      </main>
    </SiteShell>
  );
}
