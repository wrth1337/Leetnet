import type { ReactNode } from 'react';
import { headerUserOf } from '@/app/header-user';
import { requireAdmin } from '@/app/admin/require-admin';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { AdminLayout, type AdminViewKey } from '@/ui/admin/admin-layout';
import { SiteShell } from '@/ui/components/site-shell';

export async function AdminFrame({ current, children }: { current: AdminViewKey; children: ReactNode }) {
  const account = await requireAdmin();
  const [partyName, navigation] = await Promise.all([readPartyName(), listNavigationPages()]);
  return (
    <SiteShell page="admin" user={headerUserOf(account)} partyName={partyName} navigation={navigation}>
      <AdminLayout current={current}>{children}</AdminLayout>
    </SiteShell>
  );
}
