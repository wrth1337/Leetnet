import type { ReactNode } from 'react';
import { headerUserOf } from '@/app/header-user';
import { requireAdmin } from '@/app/admin/require-admin';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { AdminLayout } from '@/ui/admin/admin-layout';
import type { AdminViewKey } from '@/ui/admin/admin-views';
import { SiteShell } from '@/ui/components/site-shell';

export async function AdminFrame({ current, split, children }: { current: AdminViewKey; split?: boolean; children: ReactNode }) {
  const account = await requireAdmin();
  const [partyName, navigation] = await Promise.all([readPartyName(), listNavigationPages()]);
  return (
    <SiteShell page="admin" fill={split} adminView={current} user={headerUserOf(account)} partyName={partyName} navigation={navigation}>
      <AdminLayout split={split}>{children}</AdminLayout>
    </SiteShell>
  );
}
