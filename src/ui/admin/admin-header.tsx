'use client';

import type { ReactNode } from 'react';
import { ViewHeader } from '@/ui/components/view-header';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';
import { adminViewLabel, type AdminViewKey } from './admin-views';

// The head of an admin view: breadcrumbs, the title with an optional count and the actions of ViewHeader.
export function AdminHeader({ view, count, action }: { view: AdminViewKey; count?: number; action?: ReactNode }) {
  const label = adminViewLabel(useLanguage(), view);
  return <ViewHeader crumbs={[{ label: useTexts().navigation.administration }, { label }]} title={label} count={count} action={action} />;
}
