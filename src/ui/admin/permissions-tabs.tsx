import { TabLinks } from '@/ui/components/tab-links';
import { groupsHref, overviewHref } from './group-types';

const tabs = [
  { key: 'overview', href: overviewHref, label: 'Übersicht' },
  { key: 'groups', href: groupsHref, label: 'Gruppen' },
] as const;

export type PermissionsTab = (typeof tabs)[number]['key'];

// Two views of "Rechte" with their own addresses; the links work without client code.
export function PermissionsTabs({ current }: { current: PermissionsTab }) {
  return <TabLinks label="Rechte" links={tabs} current={current} />;
}
