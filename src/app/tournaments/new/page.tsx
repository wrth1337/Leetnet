import { FeatureOffPage, featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { forbidden } from 'next/navigation';
import { currentTexts } from '@/app/language-http';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { forbiddenTitle } from '@/app/status-titles';
import { canManageTournaments } from '@/domain/tournaments';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { SiteShell } from '@/ui/components/site-shell';
import { TournamentForm } from '@/ui/tournaments/tournament-form';

export async function generateMetadata(): Promise<Metadata> {
  if (!await isFeatureEnabled('tournaments')) return featureOffMetadata();
  const account = await currentAccount();
  return { title: account && !canManageTournaments(account) ? await forbiddenTitle() : (await currentTexts()).tournaments.form.createTitle };
}

export default async function Page() {
  if (!await isFeatureEnabled('tournaments')) return <FeatureOffPage />;
  const account = await requireAccount();
  if (!canManageTournaments(account)) forbidden();
  return (
    <SiteShell page="tournaments" user={headerUserOf(account)} partyName={await readPartyName()}
      navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <TournamentForm />
      </main>
    </SiteShell>
  );
}
