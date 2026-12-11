'use client';

import type { AnnouncementEntry } from '@/server/announcements';
import { AnnouncementList } from '@/ui/announcements/announcement-list';
import { ButtonLink } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { useTexts } from '@/ui/i18n/language-provider';
import { ArchiveIcon, ForwardIcon, PlusIcon } from '@/ui/icons';
import { HomeSection } from './home-section';

// Newest first; the newest one stands out. `announcements` null: loading failed.
export function AnnouncementSection({ announcements, canCreate, canEdit }: {
  announcements: AnnouncementEntry[] | null;
  canCreate: boolean;
  canEdit: boolean;
}) {
  const texts = useTexts().content.announcements;
  const home = useTexts().home.announcements;
  const write = canCreate && <ButtonLink size="sm" href="/announcements/new"><PlusIcon />{texts.compose}</ButtonLink>;
  return (
    <HomeSection id="home-announcements" title={home.title}
      actions={(
        <>
          <ButtonLink variant="ghost" size="sm" href="/announcements">{home.all}<ForwardIcon /></ButtonLink>
          {canEdit && <ButtonLink variant="ghost" size="sm" href="/announcements/withdrawn"><ArchiveIcon />{texts.withdrawnLink}</ButtonLink>}
          {write}
        </>
      )}
      failure={announcements ? null : texts.loadFailed}>
      {announcements?.length === 0 && <EmptyState compact action={write || undefined}>{texts.empty}</EmptyState>}
      {announcements && announcements.length > 0 && <AnnouncementList announcements={announcements} headingLevel={3} highlightFirst />}
    </HomeSection>
  );
}
