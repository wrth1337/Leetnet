import type { ReactNode } from 'react';
import { headerUserOf } from '@/app/header-user';
import { requireAccount } from '@/app/auth-http';
import { chatActor } from '@/server/chat/access';
import { listChats } from '@/server/chat/list';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { ChatView } from '@/ui/chat/chat-view';
import { SiteShell } from '@/ui/components/site-shell';

// The chat list stays in place while the open conversation below /chat changes.
export default async function Layout({ children }: { children: ReactNode }) {
  const account = await requireAccount();
  const partyName = await readPartyName();
  return (
    <SiteShell page="chat" user={headerUserOf(account)} partyName={partyName} navigation={await listNavigationPages()}>
      <ChatView chats={await listChats(chatActor(account))} ownId={account.id}>{children}</ChatView>
    </SiteShell>
  );
}
