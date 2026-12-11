import { FeatureOffPage } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { ReactNode } from 'react';
import { headerUserOf } from '@/app/header-user';
import { requireAccount } from '@/app/auth-http';
import { currentLanguage, currentTexts } from '@/app/language-http';
import { chatActor } from '@/server/chat/access';
import { listChats } from '@/server/chat/list';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { ChatView } from '@/ui/chat/chat-view';
import { SiteShell } from '@/ui/components/site-shell';

// The chat list stays in place while the open conversation below /chat changes.
export default async function Layout({ children }: { children: ReactNode }) {
  if (!await isFeatureEnabled('chat')) return <FeatureOffPage />;
  const account = await requireAccount();
  const partyName = await readPartyName();
  return (
    <SiteShell page="chat" user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages(account)}>
      <ChatView chats={await listChats(chatActor(account), await currentLanguage())} ownId={account.id} title={(await currentTexts()).chat.title}>{children}</ChatView>
    </SiteShell>
  );
}
