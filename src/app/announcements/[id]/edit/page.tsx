import type { Metadata } from 'next';
import { cache } from 'react';
import { headerUserOf } from '@/app/header-user';
import { forbidden, notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { forbiddenTitle, notFoundTitle } from '@/app/status-titles';
import { canEditAnnouncement } from '@/domain/announcements';
import { readAnnouncementForEditor } from '@/server/announcements';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { SiteShell } from '@/ui/components/site-shell';
import { ContentEditor } from '@/ui/content-editor';

const loadAnnouncement = cache(readAnnouncementForEditor);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const account = await currentAccount();
  if (!account) return {};
  if (!canEditAnnouncement(account)) return { title: forbiddenTitle };
  return { title: await loadAnnouncement((await params).id) ? 'Ankündigung bearbeiten' : notFoundTitle };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const account = await requireAccount();
  if (!canEditAnnouncement(account)) forbidden();
  const announcement = await loadAnnouncement((await params).id);
  if (!announcement) notFound();
  const partyName = await readPartyName();
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages()}>
      <main className="editor-page" id="start" tabIndex={-1}>
        <ContentEditor kind="announcement" content={announcement} />
      </main>
    </SiteShell>
  );
}
