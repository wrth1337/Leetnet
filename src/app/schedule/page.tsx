import { FeatureOffPage } from '@/app/feature-off';
import { isFeatureEnabled } from '@/server/features';
import type { Metadata } from 'next';
import { requireAccount } from '@/app/auth-http';
import { headerUserOf } from '@/app/header-user';
import { listNavigationPages } from '@/server/pages';
import { readPartyName } from '@/server/party-name';
import { readSchedule } from '@/server/schedule';
import { SiteShell } from '@/ui/components/site-shell';
import { ScheduleView } from '@/ui/schedule/schedule-view';

export const metadata: Metadata = { title: 'Programm' };

export default async function Page() {
  if (!await isFeatureEnabled('schedule')) return <FeatureOffPage />;
  const account = await requireAccount();
  const schedule = await readSchedule(account).catch((error: unknown) => {
    console.error('Could not load the programme:', error);
    return null;
  });
  return (
    <SiteShell page="schedule" user={headerUserOf(account)} partyName={await readPartyName()} navigation={await listNavigationPages(account)}>
      <main className="view" id="start" tabIndex={-1}>
        <ScheduleView initial={schedule} />
      </main>
    </SiteShell>
  );
}
