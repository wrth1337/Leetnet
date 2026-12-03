import type { ReactNode } from 'react';
import { AnnouncementsIcon, ChatRoomsIcon, ParticipantsIcon, PagesIcon, PermissionsIcon, SettingsIcon } from '@/ui/icons';

// The single list of admin views: navigation, headings and routes derive from it.
export const adminViews = [
  { key: 'settings', href: '/admin/settings', label: 'Einstellungen', Icon: SettingsIcon },
  { key: 'participants', href: '/admin/participants', label: 'Teilnehmer', Icon: ParticipantsIcon },
  { key: 'permissions', href: '/admin/permissions', label: 'Rechte', Icon: PermissionsIcon },
  { key: 'chat-rooms', href: '/admin/chat-rooms', label: 'Chaträume', Icon: ChatRoomsIcon },
  { key: 'pages', href: '/admin/pages', label: 'Seiten', Icon: PagesIcon },
  { key: 'announcements', href: '/admin/announcements', label: 'Ankündigungen', Icon: AnnouncementsIcon },
] as const;

export type AdminViewKey = (typeof adminViews)[number]['key'];

export function AdminLayout({ current, children }: { current: AdminViewKey; children: ReactNode }) {
  const view = adminViews.find((entry) => entry.key === current)!;
  return (
    <div className="admin-layout">
      <nav className="admin-navigation" aria-label="Verwaltung">
        <ul>
          {adminViews.map(({ key, href, label, Icon }) => (
            <li key={key}>
              <a href={href} aria-current={key === current ? 'page' : undefined}>
                <Icon />
                <span>{label}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main className="admin-main" id="start" tabIndex={-1}>
        <h1>{view.label}</h1>
        {children}
      </main>
    </div>
  );
}
