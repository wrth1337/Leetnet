import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { currentAccount, requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { notFoundTitle } from '@/app/status-titles';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { readProfile } from '@/server/profiles';
import { SiteShell } from '@/ui/components/site-shell';
import { ProfilePage } from '@/ui/profile-page';

const loadProfile = cache(readProfile);

export async function generateMetadata({ params }: { params: Promise<{ accountId: string }> }): Promise<Metadata> {
  if (!await currentAccount()) return {};
  return { title: (await loadProfile((await params).accountId))?.nickname ?? notFoundTitle };
}

export default async function Page({ params }: { params: Promise<{ accountId: string }> }) {
  const account = await requireAccount();
  const profile = await loadProfile((await params).accountId);
  if (!profile) notFound();
  return (
    <SiteShell user={headerUserOf(account)} partyName={await readPartyName()} navigation={await listNavigationPages()}>
      <ProfilePage profile={profile} own={profile.id === String(account.id)} />
    </SiteShell>
  );
}
