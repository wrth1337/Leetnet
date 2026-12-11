'use client';

import type { Ref } from 'react';
import type { AnnouncementEntry } from '@/server/announcements';
import { AnnouncementAudience } from '@/ui/announcements/announcement-audience';
import { AppLink } from '@/ui/components/app-link';
import { PersonLink } from '@/ui/components/person-link';
import { useTexts } from '@/ui/i18n/language-provider';
import { AnnouncementsIcon, ChatIcon } from '@/ui/icons';

// The rows of published announcements, as the home page and the overview show them.
export function AnnouncementList({ announcements, headingLevel, highlightFirst, focusedId, focusedRef }: {
  announcements: AnnouncementEntry[];
  headingLevel: 2 | 3;
  // The newest one stands out on a raised surface.
  highlightFirst?: boolean;
  // The title link of this announcement gets `focusedRef`, so that the caller can move the focus to it.
  focusedId?: string | null;
  focusedRef?: Ref<HTMLAnchorElement>;
}) {
  const texts = useTexts().content.announcements.commentCount;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <ul className="home-announcements">
      {announcements.map((item, index) => (
        <li key={item.id} className={highlightFirst && index === 0 ? 'home-announcement home-announcement-latest' : 'home-announcement'}>
          <span className="home-tile home-tile-announcement" aria-hidden="true"><AnnouncementsIcon /></span>
          <div className="home-announcement-text">
            <Heading className="home-announcement-title">
              <AppLink href={`/announcements/${item.id}`} ref={item.id === focusedId ? focusedRef : undefined}>{item.title}</AppLink>
            </Heading>
            <p className="home-excerpt">{item.excerpt}</p>
            <p className="home-meta">
              <PersonLink id={item.authorId}>{item.authorName}</PersonLink>
              <span aria-hidden="true">·</span>
              <time dateTime={item.publishedAt} title={item.publishedExact}>{item.publishedAge}</time>
              <span aria-hidden="true">·</span>
              <span className="home-comments"><ChatIcon />{item.commentCount === 1 ? texts.one : texts.other(item.commentCount)}</span>
            </p>
            <AnnouncementAudience audience={item.audience} />
          </div>
        </li>
      ))}
    </ul>
  );
}
