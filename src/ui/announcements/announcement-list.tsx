'use client';

import type { Ref } from 'react';
import type { AnnouncementEntry } from '@/server/announcements';
import { AnnouncementAudience } from '@/ui/announcements/announcement-audience';
import { AppLink } from '@/ui/components/app-link';
import { Avatar } from '@/ui/components/avatar';
import { PersonLink } from '@/ui/components/person-link';
import { useTexts } from '@/ui/i18n/language-provider';
import { ChatIcon } from '@/ui/icons';

// The cards of published announcements, as the home page and the overview show them.
export function AnnouncementList({ announcements, headingLevel, focusedId, focusedRef }: {
  announcements: AnnouncementEntry[];
  headingLevel: 2 | 3;
  // The title link of this announcement gets `focusedRef`, so that the caller can move the focus to it.
  focusedId?: string | null;
  focusedRef?: Ref<HTMLAnchorElement>;
}) {
  const texts = useTexts().content.announcements;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <ul className="home-announcements">
      {announcements.map((item) => (
        <li key={item.id} className="home-announcement">
          <div className="home-announcement-head">
            {item.unread && <span className="home-unread" role="img" aria-label={texts.unread} />}
            <Heading className="home-announcement-title">
              <AppLink href={`/announcements/${item.id}`} ref={item.id === focusedId ? focusedRef : undefined}>{item.title}</AppLink>
            </Heading>
            <AnnouncementAudience audience={item.audience} />
          </div>
          <p className="home-excerpt">{item.excerpt}</p>
          <p className="home-meta">
            <Avatar id={item.authorId} size="sm">{item.authorInitials}</Avatar>
            <PersonLink id={item.authorId}>{item.authorName}</PersonLink>
            <span aria-hidden="true">·</span>
            <time dateTime={item.publishedAt} title={item.publishedExact}>{item.publishedAge}</time>
            <span className="home-comments">
              <ChatIcon />{item.commentCount === 1 ? texts.commentCount.one : texts.commentCount.other(item.commentCount)}
            </span>
          </p>
          {item.pollVoters !== null && (
            <p className="home-poll">
              <AppLink href={`/announcements/${item.id}#poll`}>
                {item.pollVoters === 1 ? texts.pollSummary.one : texts.pollSummary.other(item.pollVoters)}
              </AppLink>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
