// The frame of the tabs of one tournament, each with an address of its own.
import { FeatureOffPage, featureOffMetadata } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import 'server-only';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { notFoundTitle } from '@/app/status-titles';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { readTournament } from '@/server/tournaments';
import { SiteShell } from '@/ui/components/site-shell';
import { TournamentView, type TournamentTab } from '@/ui/tournaments/tournament-view';

const load = cache(async (id: string) => {
  const account = await currentAccount();
  return account ? readTournament(account, id) : null;
});

export async function tournamentMetadata(params: Promise<{ id: string }>): Promise<Metadata> {
  if (!await isFeatureEnabled('tournaments')) return featureOffMetadata();
  if (!await currentAccount()) return {};
  return { title: (await load((await params).id))?.tournament.title ?? await notFoundTitle() };
}

export async function TournamentPage({ params, tab }: { params: Promise<{ id: string }>; tab?: TournamentTab }) {
  if (!await isFeatureEnabled('tournaments')) return <FeatureOffPage />;
  const account = await requireAccount();
  const { id } = await params;
  const data = await load(id);
  if (!data) notFound();
  return (
    <SiteShell page="tournaments" user={headerUserOf(account)} partyName={await readPartyName()}
      navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <TournamentView key={id} id={id} tab={tab} initial={data} />
      </main>
    </SiteShell>
  );
}
