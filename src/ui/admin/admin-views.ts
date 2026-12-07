import { AnnouncementsIcon, ChatRoomsIcon, ComponentsIcon, FilesIcon, PagesIcon, ParticipantsIcon, PermissionsIcon, SettingsIcon } from '@/ui/icons';

// The single list of admin views: sidebar entries, headings and routes derive from it.
export const adminViews = [
  { key: 'settings', href: '/admin/settings', label: 'Einstellungen', Icon: SettingsIcon },
  { key: 'participants', href: '/admin/participants', label: 'Teilnehmer', Icon: ParticipantsIcon },
  { key: 'permissions', href: '/admin/permissions', label: 'Rechte', Icon: PermissionsIcon },
  { key: 'chat-rooms', href: '/admin/chat-rooms', label: 'Chaträume', Icon: ChatRoomsIcon },
  { key: 'files', href: '/admin/files', label: 'Dateiablage', Icon: FilesIcon },
  { key: 'pages', href: '/admin/pages', label: 'Seiten', Icon: PagesIcon },
  { key: 'announcements', href: '/admin/announcements', label: 'Ankündigungen', Icon: AnnouncementsIcon },
] as const;

// Only in development and tests; see app/admin/component-gallery.ts.
export const galleryView = { key: 'components', href: '/admin/components', label: 'Komponenten', Icon: ComponentsIcon } as const;

export type AdminViewKey = (typeof adminViews)[number]['key'] | typeof galleryView.key;
