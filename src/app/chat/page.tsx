import { featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { currentLanguage, currentTexts } from '@/app/language-http';
import { readSystemRoom } from '@/server/chat/messages';
import { OpenLastRoom } from '@/ui/chat/open-last-room';

export async function generateMetadata(): Promise<Metadata> {
  if (!await isFeatureEnabled('chat')) return featureOffMetadata();
  if (!await currentAccount()) return {};
  return { title: (await currentTexts()).chat.title };
}

export default async function Page() {
  // The layout shows that the area is switched off.
  if (!await isFeatureEnabled('chat')) return null;
  // A layout does not guard its pages on its own: every page checks the session itself.
  const account = await requireAccount();
  const room = await readSystemRoom(await currentLanguage());
  return <OpenLastRoom ownId={account.id} systemRoomId={room.id} />;
}
