import { featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { notFoundTitle } from '@/app/status-titles';
import { currentLanguage } from '@/app/language-http';
import { chatActor } from '@/server/chat/access';
import { ownSender } from '@/app/chat/own-sender';
import { loadRoom } from '@/server/chat/messages';
import { Conversation } from '@/ui/chat/conversation';

// The metadata and the page ask for the same room.
const readRoom = cache(async (id: string) => {
  const account = await currentAccount();
  return account ? loadRoom(chatActor(account), id, await currentLanguage()) : null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  if (!await isFeatureEnabled('chat')) return featureOffMetadata();
  const account = await currentAccount();
  if (!account) return {};
  const room = await readRoom((await params).id);
  return { title: room?.name ?? await notFoundTitle() };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  // The layout shows that the area is switched off.
  if (!await isFeatureEnabled('chat')) return null;
  const account = await requireAccount();
  const room = await readRoom((await params).id);
  if (!room) notFound();
  return <Conversation key={room.id} chat={{ kind: 'room', ...room }} own={ownSender(account)} />;
}
