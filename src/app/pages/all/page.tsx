import { FeatureOffPage } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { formatDay } from '@/domain/time-format';
import { listAllPages, listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { SiteShell } from '@/ui/components/site-shell';
import { ViewHeader } from '@/ui/components/view-header';
import { PageList } from '@/ui/page-list';
import { currentLanguage, currentTexts } from '@/app/language-http';

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await currentTexts()).content.pages.title });

export default async function Page() {
  if (!await isFeatureEnabled('pages')) return <FeatureOffPage />;
  const account = await requireAccount();
  const language = await currentLanguage();
  const pages = await listAllPages(account).catch((error: unknown) => {
    console.error('Could not load the page list:', error);
    return null;
  });
  return (
    <SiteShell user={headerUserOf(account)} partyName={await readPartyName()} navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <ViewHeader title={(await currentTexts()).content.pages.title} />
        <PageList pages={pages && pages.map(({ id, title, authorName, own, updatedAt }) => ({
          id, title, authorName, own, updatedAt: updatedAt.toISOString(), updatedDay: formatDay(language, updatedAt),
        }))} />
      </main>
    </SiteShell>
  );
}
