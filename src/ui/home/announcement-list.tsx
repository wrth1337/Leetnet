import type { AnnouncementEntry } from '@/server/announcements';
import { AnnouncementList } from '@/ui/announcements/announcement-list';
import { ButtonLink } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { ArchiveIcon, ForwardIcon, PlusIcon } from '@/ui/icons';
import { HomeSection } from './home-section';

// Newest first; the newest one stands out. `announcements` null: loading failed.
export function AnnouncementSection({ announcements, canCreate, canEdit }: {
  announcements: AnnouncementEntry[] | null;
  canCreate: boolean;
  canEdit: boolean;
}) {
  const write = canCreate && <ButtonLink size="sm" href="/announcements/new"><PlusIcon />Ankündigung verfassen</ButtonLink>;
  return (
    <HomeSection id="home-announcements" title="Ankündigungen"
      actions={(
        <>
          <ButtonLink variant="ghost" size="sm" href="/announcements">Alle Ankündigungen<ForwardIcon /></ButtonLink>
          {canEdit && <ButtonLink variant="ghost" size="sm" href="/announcements/withdrawn"><ArchiveIcon />Zurückgenommene</ButtonLink>}
          {write}
        </>
      )}
      failure={announcements ? null : 'Die Ankündigungen konnten nicht geladen werden.'}>
      {announcements?.length === 0 && <EmptyState compact action={write || undefined}>Keine aktuellen Ankündigungen.</EmptyState>}
      {announcements && announcements.length > 0 && <AnnouncementList announcements={announcements} headingLevel={3} highlightFirst />}
    </HomeSection>
  );
}
