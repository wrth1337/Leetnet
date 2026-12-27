import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { currentAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { currentLanguage, currentTexts } from '@/app/language-http';
import { httpsEnabled } from '@/server/environment';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { SiteShell } from '@/ui/components/site-shell';
import { HttpsHelpPage } from '@/ui/https-help-page';

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await currentTexts()).https.title });

// Open to everyone: the browser warning comes before the sign-in.
export default async function Page() {
  if (!httpsEnabled()) notFound();
  const account = await currentAccount();
  const [partyName, navigation] = await Promise.all([readPartyName(), account ? listNavigationPages(account) : []]);
  return (
    <SiteShell user={headerUserOf(account)} partyName={partyName} navigation={navigation}>
      <HttpsHelpPage language={await currentLanguage()} />
    </SiteShell>
  );
}
