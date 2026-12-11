import { featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { currentLanguage } from '@/app/language-http';
import { chatActor } from '@/server/chat/access';
import { loadRoom, readSystemRoom } from '@/server/chat/messages';
import { Conversation } from '@/ui/chat/conversation';

export async function generateMetadata(): Promise<Metadata> {
  if (!await isFeatureEnabled('chat')) return featureOffMetadata();
  if (!await currentAccount()) return {};
  return { title: (await readSystemRoom(await currentLanguage())).name };
}

export default async function Page() {
  // The layout shows that the area is switched off.
  if (!await isFeatureEnabled('chat')) return null;
  // A layout does not guard its pages on its own: every page checks the session itself.
  const account = await requireAccount();
  const language = await currentLanguage();
  const room = await loadRoom(chatActor(account), (await readSystemRoom(language)).id, language);
  if (!room) throw new Error('Every active account can read the system room.');
  // On narrow screens /chat shows only the list.
  return <Conversation key={room.id} chat={{ kind: 'room', ...room }} ownId={account.id} narrowView="list" />;
}
