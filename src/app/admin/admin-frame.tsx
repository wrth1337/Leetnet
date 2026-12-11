import type { ReactNode } from 'react';
import { headerUserOf } from '@/app/header-user';
import { requireAdmin } from '@/app/admin/require-admin';
import { readPartyName } from '@/server/party-name';
import { listNavigationPages } from '@/server/pages';
import { readEnabledFeatures } from '@/server/features';
import { FeatureOffHint } from '@/ui/admin/feature-off-hint';
import { AdminLayout } from '@/ui/admin/admin-layout';
import { adminViews, type AdminViewKey } from '@/ui/admin/admin-views';
import { SiteShell } from '@/ui/components/site-shell';

export async function AdminFrame({ current, split, children }: { current: AdminViewKey; split?: boolean; children: ReactNode }) {
  const account = await requireAdmin();
  const [partyName, navigation, enabled] = await Promise.all([
    readPartyName(), listNavigationPages(account), readEnabledFeatures(),
  ]);
  const view = adminViews.find((candidate) => candidate.key === current);
  const switchedOff = view && 'feature' in view && !enabled.has(view.feature) ? view.feature : null;
  return (
    <SiteShell page="admin" fill={split} adminView={current} user={headerUserOf(account)} partyName={partyName} navigation={navigation}>
      <AdminLayout split={split}>
        {switchedOff && <FeatureOffHint feature={switchedOff} />}
        {children}
      </AdminLayout>
    </SiteShell>
  );
}
