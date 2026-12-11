'use client';

import { useTexts } from '@/ui/i18n/language-provider';
import { Notice } from '@/ui/components/notice';
import { EmptyState } from '@/ui/components/empty-state';
import { AppLink } from '@/ui/components/app-link';
import { PersonLink } from '@/ui/components/person-link';
import { AnnouncementAudience } from '@/ui/announcements/announcement-audience';
import type { GroupColor } from '@/domain/group-colors';

type Entry = {
  id: string; title: string; authorId: string; authorName: string; withdrawnAt: string; withdrawnTime: string;
  audience: { id: string; name: string; color: GroupColor }[];
};

export function WithdrawnAnnouncements({ announcements }: { announcements: Entry[] | null }) {
  const texts = useTexts().content.announcements;
  if (announcements === null) {
    return <Notice kind="error">{texts.loadFailedReload}</Notice>;
  }
  if (announcements.length === 0) return <EmptyState>{texts.emptyWithdrawn}</EmptyState>;
  return (
    <ul className="content-list">
      {announcements.map((item) => (
        <li key={item.id}>
          <AppLink href={`/announcements/${item.id}`}>{item.title}</AppLink>
          <p className="content-meta">
            {texts.by} <PersonLink id={item.authorId}>{item.authorName}</PersonLink> · {texts.withdrawnOn} <time dateTime={item.withdrawnAt}>{item.withdrawnTime}</time>
          </p>
          <AnnouncementAudience audience={item.audience} />
        </li>
      ))}
    </ul>
  );
}
