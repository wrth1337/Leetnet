import type { Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';
import type { Crumb } from '@/ui/components/view-header';
import { AnnouncementsIcon, ChatRoomsIcon, ComponentsIcon, FilesIcon, LogIcon, PagesIcon, ParticipantsIcon, PermissionsIcon, ScreenIcon, SettingsIcon } from '@/ui/icons';

// The single list of admin views: sidebar entries, headings and routes derive from it. A view with a `feature`
// manages that area and says so while the area is switched off.
export const adminViews = [
  { key: 'settings', href: '/admin/settings', Icon: SettingsIcon },
  { key: 'participants', href: '/admin/participants', Icon: ParticipantsIcon },
  { key: 'permissions', href: '/admin/permissions', Icon: PermissionsIcon },
  { key: 'chat-rooms', href: '/admin/chat-rooms', Icon: ChatRoomsIcon, feature: 'chat' },
  { key: 'files', href: '/admin/files', Icon: FilesIcon, feature: 'files' },
  { key: 'pages', href: '/admin/pages', Icon: PagesIcon, feature: 'pages' },
  { key: 'announcements', href: '/admin/announcements', Icon: AnnouncementsIcon, feature: 'announcements' },
  { key: 'screen', href: '/admin/screen', Icon: ScreenIcon, feature: 'screen' },
  { key: 'log', href: '/admin/log', Icon: LogIcon },
] as const;

// Only in development and tests; see app/admin/component-gallery.ts.
export const galleryView = { key: 'components', href: '/admin/components', Icon: ComponentsIcon } as const;

export type AdminViewKey = (typeof adminViews)[number]['key'] | typeof galleryView.key;

// The name of a view comes from the text module of the navigation, the one place that holds it in both languages.
export const adminViewLabel = (language: Language, key: AdminViewKey) => textsFor(language).navigation.admin[key];

// The way to a page below an admin view, such as an editor; that page appends itself.
export function adminCrumbs(language: Language, view: AdminViewKey): Crumb[] {
  const { href } = [...adminViews, galleryView].find((entry) => entry.key === view)!;
  return [{ label: textsFor(language).navigation.administration }, { label: adminViewLabel(language, view), href }];
}
