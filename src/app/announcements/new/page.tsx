import type { Metadata } from 'next';
import { headerUserOf } from '@/app/header-user';
import { forbidden } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { forbiddenTitle } from '@/app/status-titles';
import { canCreateAnnouncement } from '@/domain/announcements';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { SiteShell } from '@/ui/components/site-shell';
import { ContentEditor } from '@/ui/content-editor';

export async function generateMetadata(): Promise<Metadata> {
  const account = await currentAccount();
  return { title: account && !canCreateAnnouncement(account) ? forbiddenTitle : 'Neue Ankündigung' };
}

export default async function Page() {
  const account = await requireAccount();
  if (!canCreateAnnouncement(account)) forbidden();
  const partyName = await readPartyName();
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages()}>
      <main className="editor-page" id="start" tabIndex={-1}>
        <ContentEditor kind="announcement" />
      </main>
    </SiteShell>
  );
}
