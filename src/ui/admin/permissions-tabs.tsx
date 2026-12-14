'use client';

import { TabLinks } from '@/ui/components/tab-links';
import { useTexts } from '@/ui/i18n/language-provider';
import { groupsHref, overviewHref } from './group-types';

const tabs = [
  { key: 'overview', href: overviewHref },
  { key: 'groups', href: groupsHref },
] as const;

export type PermissionsTab = (typeof tabs)[number]['key'];

// Two views of "Permissions" with their own addresses; the links work without client code.
export function PermissionsTabs({ current }: { current: PermissionsTab }) {
  const texts = useTexts().admin.groups;
  const links = tabs.map((tab) => ({ ...tab, label: texts[tab.key === 'overview' ? 'overview' : 'groups'] }));
  return <TabLinks label={texts.tabsLabel} links={links} current={current} />;
}
