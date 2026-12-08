import { TabLinks } from '@/ui/components/tab-links';

const tabs = [
  { key: 'categories', href: '/admin/files', label: 'Kategorien' },
  { key: 'uploads', href: '/admin/files/uploads', label: 'Offene Uploads' },
  { key: 'downloads', href: '/admin/files/downloads', label: 'Downloads' },
] as const;

export type FilesTab = (typeof tabs)[number]['key'];

// The views of "Dateiablage" with their own addresses; the links work without client code.
export function FilesTabs({ current }: { current: FilesTab }) {
  return <TabLinks label="Dateiablage" links={tabs} current={current} />;
}
