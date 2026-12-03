import type { Metadata } from 'next';
import { cache } from 'react';
import { headerUserOf } from '@/app/header-user';
import { forbidden, notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { forbiddenTitle, notFoundTitle } from '@/app/status-titles';
import { canEditPage } from '@/domain/pages';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages, readPageForEditor } from '@/server/pages';
import { SiteShell } from '@/ui/components/site-shell';
import { ContentEditor } from '@/ui/content-editor';

const loadPage = cache(readPageForEditor);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const account = await currentAccount();
  if (!account) return {};
  const page = await loadPage((await params).id);
  if (!page) return { title: notFoundTitle };
  return { title: canEditPage(account, page) ? 'Seite bearbeiten' : forbiddenTitle };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const account = await requireAccount();
  const page = await loadPage((await params).id);
  if (!page) notFound();
  if (!canEditPage(account, page)) forbidden();
  const partyName = await readPartyName();
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages()}>
      <main className="editor-page" id="start" tabIndex={-1}>
        <ContentEditor kind="page" content={{ id: page.id, title: page.title, body: page.body }} />
      </main>
    </SiteShell>
  );
}
