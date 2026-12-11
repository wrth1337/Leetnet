import { FeatureOffPage } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { currentTexts } from '@/app/language-http';
import { requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { listTournaments } from '@/server/tournaments';
import { SiteShell } from '@/ui/components/site-shell';
import { TournamentListView } from '@/ui/tournaments/tournament-list';

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await currentTexts()).tournaments.list.title });

export default async function Page() {
  if (!await isFeatureEnabled('tournaments')) return <FeatureOffPage />;
  const account = await requireAccount();
  const list = await listTournaments(account).catch((error: unknown) => {
    console.error('Could not load the tournaments:', error);
    return null;
  });
  return (
    <SiteShell page="tournaments" user={headerUserOf(account)} partyName={await readPartyName()}
      navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <TournamentListView initial={list} />
      </main>
    </SiteShell>
  );
}
