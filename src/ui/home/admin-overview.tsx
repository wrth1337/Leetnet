import type { FeatureKey } from '@/domain/features';
import { formatFileSize } from '@/domain/file-size';
import type { Language } from '@/domain/i18n/languages';
import type { AdminOverview } from '@/server/admin-overview';
import { adminViewLabel, adminViews, type AdminViewKey } from '@/ui/admin/admin-views';
import { ButtonLink } from '@/ui/components/button';
import { ForwardIcon } from '@/ui/icons';
import { HomeSection } from './home-section';
import { AppLink } from '@/ui/components/app-link';

function tiles(language: Language, { participants, storage, announcements, chatRooms }: AdminOverview): { key: AdminViewKey; value: string; note: string }[] {
  return [
    { key: 'participants', value: String(participants.active), note: `aktiv · ${participants.disabled} deaktiviert` },
    { key: 'files', value: formatFileSize(language, storage.usedBytes), note: `belegt · ${formatFileSize(language, storage.freeBytes)} frei` },
    { key: 'announcements', value: String(announcements.active), note: `aktiv · ${announcements.withdrawn} zurückgenommen` },
    { key: 'chat-rooms', value: String(chatRooms), note: chatRooms === 1 ? 'Raum' : 'Räume' },
  ];
}

// `overview` null: loading failed.
export function AdminSection({ language, overview, enabled }: { language: Language; overview: AdminOverview | null; enabled: FeatureKey[] }) {
  return (
    <HomeSection id="home-admin" title="Verwaltung"
      actions={<ButtonLink variant="ghost" size="sm" href="/admin">Zur Verwaltung<ForwardIcon /></ButtonLink>}
      failure={overview ? null : 'Die Kennzahlen konnten nicht geladen werden.'}>
      {overview && (
        <ul className="home-figures">
          {tiles(language, overview).map(({ key, value, note }) => {
            // Name, icon and address are those of the sidebar.
            const view = adminViews.find((candidate) => candidate.key === key)!;
            // No figures of a switched-off area; its view stays reachable in the sidebar.
            if ('feature' in view && !enabled.includes(view.feature)) return null;
            const { href, Icon } = view;
            const label = adminViewLabel(language, key);
            return (
              <li key={key}>
                <AppLink className="home-figure" href={href}>
                  <span className="home-figure-name"><Icon />{label}</span>
                  <span className="home-figure-value">{value}</span>
                  <span className="home-figure-note">{note}</span>
                </AppLink>
              </li>
            );
          })}
        </ul>
      )}
    </HomeSection>
  );
}
