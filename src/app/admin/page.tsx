import { redirect } from 'next/navigation';
import { requireAccount } from '@/app/auth-http';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { listGroupsWithGrants } from '@/server/groups';
import { readPartyName } from '@/server/party-name';
import { AdminDashboard } from '@/ui/admin-dashboard';
import { SiteShell } from '@/ui/components/site-shell';

export default async function Page({ searchParams }: {
  searchParams: Promise<{ party?: string | string[] }>;
}) {
  const account = await requireAccount();
  if (!canPerformGlobalAction(account, adminDashboardAction)) redirect('/account?admin=forbidden');

  const [{ party }, partyName, groups] = await Promise.all([
    searchParams,
    readPartyName(),
    listGroupsWithGrants().catch((error: unknown) => {
      console.error('Could not load the groups for the admin dashboard:', error);
      return null;
    }),
  ]);
  const partyStatus = party === 'saved' || party === 'invalid' || party === 'failed' ? party : undefined;

  return (
    <SiteShell page="admin" signedIn showAdmin partyName={partyName}>
      <AdminDashboard groups={groups} partyName={partyName} partyStatus={partyStatus} />
    </SiteShell>
  );
}
