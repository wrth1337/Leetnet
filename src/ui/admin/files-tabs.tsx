import { TabLinks } from '@/ui/components/tab-links';
import { useTexts } from '@/ui/i18n/language-provider';

const tabs = [
  { key: 'categories', href: '/admin/files' },
  { key: 'uploads', href: '/admin/files/uploads' },
  { key: 'downloads', href: '/admin/files/downloads' },
] as const;

export type FilesTab = (typeof tabs)[number]['key'];

// The views of "File storage" with their own addresses; the links work without client code.
export function FilesTabs({ current }: { current: FilesTab }) {
  const texts = useTexts().adminContent;
  return <TabLinks label={texts.filesTabs.label} links={tabs.map(({ key, href }) => ({ key, href, label: texts.filesTabs[key] }))} current={current} />;
}
