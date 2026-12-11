import { featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { notFoundTitle } from '@/app/status-titles';
import { currentLanguage } from '@/app/language-http';
import { chatActor } from '@/server/chat/access';
import { loadRoom } from '@/server/chat/messages';
import { Conversation } from '@/ui/chat/conversation';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!await isFeatureEnabled('chat')) return featureOffMetadata();
  const account = await currentAccount();
  if (!account) return {};
  const room = await loadRoom(chatActor(account), (await params).id, await currentLanguage());
  return { title: room?.name ?? await notFoundTitle() };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  // The layout shows that the area is switched off.
  if (!await isFeatureEnabled('chat')) return null;
  const account = await requireAccount();
  const room = await loadRoom(chatActor(account), (await params).id, await currentLanguage());
  if (!room) notFound();
  return <Conversation key={room.id} chat={{ kind: 'room', ...room }} ownId={account.id} />;
}
