'use client';

import type { HomeSchedule } from '@/server/schedule';
import { AppLink } from '@/ui/components/app-link';
import { useTexts } from '@/ui/i18n/language-provider';
import { ChevronRightIcon } from '@/ui/icons';

// What is running and what comes next, side by side. A card without content is left out, and without both the strip.
export function NowNext({ now, next }: Pick<HomeSchedule, 'now' | 'next'>) {
  const texts = useTexts().home.schedule;
  if (!now && !next) return null;
  return (
    <div className="home-now-next">
      {now && (
        <AppLink className="home-card home-now" href={now.href}>
          <span className="home-now-dot" aria-hidden="true" />
          <span className="home-card-text">
            <span className="home-card-label home-card-label-running">{texts.now}</span>
            <span className="home-card-title">{now.titles}</span>
            {now.detail && <span className="home-card-meta">{now.detail}</span>}
          </span>
          <ChevronRightIcon />
        </AppLink>
      )}
      {next && (
        <AppLink className="home-card home-next" href={next.href}>
          <span className="home-next-time">{next.time}</span>
          <span className="home-card-text">
            <span className="home-card-label">{`${texts.next} · ${next.startsIn}`}</span>
            <span className="home-card-title">{next.title}</span>
            {next.location && <span className="home-card-meta">{next.location}</span>}
          </span>
          <ChevronRightIcon />
        </AppLink>
      )}
    </div>
  );
}
