import { featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { cache } from 'react';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { currentLanguage } from '@/app/language-http';
import { chatActor } from '@/server/chat/access';
import { ownSender } from '@/app/chat/own-sender';
import { loadRoom, readSystemRoom } from '@/server/chat/messages';
import { Conversation } from '@/ui/chat/conversation';

// The metadata and the page ask for the same room.
const systemRoom = cache(readSystemRoom);

export async function generateMetadata(): Promise<Metadata> {
  if (!await isFeatureEnabled('chat')) return featureOffMetadata();
  if (!await currentAccount()) return {};
  return { title: (await systemRoom(await currentLanguage())).name };
}

export default async function Page() {
  // The layout shows that the area is switched off.
  if (!await isFeatureEnabled('chat')) return null;
  // A layout does not guard its pages on its own: every page checks the session itself.
  const account = await requireAccount();
  const language = await currentLanguage();
  const room = await loadRoom(chatActor(account), (await systemRoom(language)).id, language);
  if (!room) throw new Error('Every active account can read the system room.');
  // On narrow screens /chat shows only the list.
  return <Conversation key={room.id} chat={{ kind: 'room', ...room }} own={ownSender(account)} narrowView="list" />;
}
