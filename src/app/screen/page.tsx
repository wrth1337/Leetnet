import { forbidden } from 'next/navigation';
import type { Metadata } from 'next';
import { FeatureOffPage } from '@/app/feature-off';
import { requireAccount } from '@/app/auth-http';
import { currentLanguage, currentTexts } from '@/app/language-http';
import { canViewScreen } from '@/domain/screen';
import { isFeatureEnabled } from '@/server/features';
import { readPartyName } from '@/server/party-name';
import { readScreen } from '@/server/screen';
import { ScreenView } from '@/ui/screen/screen-view';

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await currentTexts()).screen.title });

// The projector view has no sidebar.
export default async function Page() {
  if (!await isFeatureEnabled('screen')) return <FeatureOffPage />;
  const account = await requireAccount();
  if (!canViewScreen(account)) forbidden();
  const screen = await readScreen(account, await currentLanguage()).catch((error: unknown) => {
    console.error('Could not load the projector view:', error);
    return null;
  });
  return <ScreenView initial={screen === 'forbidden' ? null : screen} partyName={await readPartyName()} />;
}
