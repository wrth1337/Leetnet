import type { ReactNode } from 'react';
import { ViewHeader, type Crumb } from '@/ui/components/view-header';
import { adminViews, galleryView, type AdminViewKey } from './admin-views';

const viewOf = (view: AdminViewKey) => [...adminViews, galleryView].find((entry) => entry.key === view)!;

// The way to a page below an admin view, such as an editor; that page appends itself.
export function adminCrumbs(view: AdminViewKey): Crumb[] {
  const { label, href } = viewOf(view);
  return [{ label: 'Verwaltung' }, { label, href }];
}

// The head of an admin view: breadcrumbs, the title with an optional count and the actions of ViewHeader.
export function AdminHeader({ view, count, action }: { view: AdminViewKey; count?: number; action?: ReactNode }) {
  const { label } = viewOf(view);
  return <ViewHeader crumbs={[{ label: 'Verwaltung' }, { label }]} title={label} count={count} action={action} />;
}
