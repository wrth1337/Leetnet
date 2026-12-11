import { featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { currentTexts } from '@/app/language-http';
import { notFoundTitle } from '@/app/status-titles';
import { chatActor } from '@/server/chat/access';
import { loadDirectChat } from '@/server/chat/direct';
import { ChatUnavailable } from '@/ui/chat/chat-unavailable';
import { Conversation } from '@/ui/chat/conversation';

// The title names the conversation partner, as the chat header does.
export async function generateMetadata({ params }: { params: Promise<{ accountId: string }> }): Promise<Metadata> {
  if (!await isFeatureEnabled('chat')) return featureOffMetadata();
  const account = await currentAccount();
  if (!account) return {};
  const direct = await loadDirectChat(chatActor(account), (await params).accountId);
  if (!direct) return { title: await notFoundTitle() };
  return { title: direct === 'self' ? (await currentTexts()).chat.title : direct.partner.nickname };
}

export default async function Page({ params }: { params: Promise<{ accountId: string }> }) {
  // The layout shows that the area is switched off.
  if (!await isFeatureEnabled('chat')) return null;
  const account = await requireAccount();
  const direct = await loadDirectChat(chatActor(account), (await params).accountId);
  if (direct === 'self') return <ChatUnavailable message={(await currentTexts()).chat.unavailable.withSelf} />;
  if (!direct) notFound();
  return (
    <Conversation key={direct.partner.id} ownId={account.id}
      chat={{ kind: 'direct', partner: direct.partner, access: direct.access }} />
  );
}
