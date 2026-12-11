import type { FeatureKey } from '@/domain/features';
import { formatFileSize } from '@/domain/file-size';
import type { Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';
import type { AdminOverview } from '@/server/admin-overview';
import { adminViewLabel, adminViews, type AdminViewKey } from '@/ui/admin/admin-views';
import { ButtonLink } from '@/ui/components/button';
import { ForwardIcon } from '@/ui/icons';
import { HomeSection } from './home-section';
import { AppLink } from '@/ui/components/app-link';

function tiles(language: Language, { participants, storage, announcements, chatRooms }: AdminOverview): { key: AdminViewKey; value: string; note: string }[] {
  const texts = textsFor(language).home.admin;
  return [
    { key: 'participants', value: String(participants.active), note: texts.participantsNote(participants.disabled) },
    { key: 'files', value: formatFileSize(language, storage.usedBytes), note: texts.storageNote(formatFileSize(language, storage.freeBytes)) },
    { key: 'announcements', value: String(announcements.active), note: texts.announcementsNote(announcements.withdrawn) },
    { key: 'chat-rooms', value: String(chatRooms), note: chatRooms === 1 ? texts.rooms.one : texts.rooms.other },
  ];
}

// `overview` null: loading failed.
export function AdminSection({ language, overview, enabled }: { language: Language; overview: AdminOverview | null; enabled: FeatureKey[] }) {
  const texts = textsFor(language).home.admin;
  return (
    <HomeSection id="home-admin" title={texts.title}
      actions={<ButtonLink variant="ghost" size="sm" href="/admin">{texts.open}<ForwardIcon /></ButtonLink>}
      failure={overview ? null : texts.loadFailed}>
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
