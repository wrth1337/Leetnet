import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { notFoundTitle } from '@/app/status-titles';
import { readEnabledFeatures } from '@/server/features';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { readProfile } from '@/server/profiles';
import { loadProfileTournaments } from '@/server/tournament-participation';
import { SiteShell } from '@/ui/components/site-shell';
import { ProfilePage } from '@/ui/profile-page';
import { currentLanguage } from '@/app/language-http';

const loadProfile = cache(readProfile);
const profileOf = async (accountId: string) => loadProfile(await currentLanguage(), accountId);

export async function generateMetadata({ params }: { params: Promise<{ accountId: string }> }): Promise<Metadata> {
  if (!await currentAccount()) return {};
  return { title: (await profileOf((await params).accountId))?.nickname ?? await notFoundTitle() };
}

export default async function Page({ params }: { params: Promise<{ accountId: string }> }) {
  const account = await requireAccount();
  const profile = await profileOf((await params).accountId);
  if (!profile) notFound();
  const enabled = await readEnabledFeatures();
  // Without them the profile stays usable. Switched off, there are none to show.
  const tournaments = !enabled.has('tournaments') ? [] : await loadProfileTournaments(await currentLanguage(), profile.id).catch((error: unknown) => {
    console.error('Could not load the tournaments of a profile:', error);
    return null;
  });
  return (
    <SiteShell user={headerUserOf(account)} partyName={await readPartyName()} navigation={await listNavigationPages(account)}>
      <ProfilePage profile={profile} own={profile.id === String(account.id)} canMessage={enabled.has('chat')} tournaments={tournaments} />
    </SiteShell>
  );
}
