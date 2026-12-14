'use client';

import type { HomeSchedule } from '@/server/schedule';
import { AppLink } from '@/ui/components/app-link';
import { ButtonLink } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { StatusDot } from '@/ui/components/status-dot';
import { ForwardIcon, TrophyIcon } from '@/ui/icons';
import { useTexts } from '@/ui/i18n/language-provider';
import { HomeSection } from './home-section';

// Everything of today that is not over, tournaments among the programme. `schedule` null: loading failed.
export function ScheduleSection({ schedule }: { schedule: HomeSchedule | null }) {
  const texts = useTexts().home.schedule;
  return (
    <HomeSection id="home-schedule" title={texts.title}
      actions={<ButtonLink variant="ghost" size="sm" href="/schedule">{texts.all}<ForwardIcon /></ButtonLink>}
      failure={schedule ? null : texts.loadFailed}>
      {schedule?.today.length === 0 && (
        <EmptyState compact>{schedule.total === 0 ? texts.none : texts.nothingMore}</EmptyState>
      )}
      {schedule && schedule.today.length > 0 && (
        <ul className="home-schedule" aria-labelledby="home-schedule">
          {schedule.today.map((entry) => {
            const detail = [entry.location, entry.until && texts.until(entry.until)].filter(Boolean).join(' · ');
            return (
              <li key={entry.id}>
                <AppLink className="home-schedule-link" href={entry.tournamentId ? `/tournaments/${entry.tournamentId}` : '/schedule'}>
                  <span className="home-schedule-time">{entry.time}</span>
                  <span className="home-schedule-text">
                    <span className="home-schedule-title">
                      {entry.title}
                      {entry.tournamentId && <span className="home-schedule-trophy" role="img" aria-label={texts.tournament}><TrophyIcon /></span>}
                    </span>
                    {detail && <span className="home-schedule-meta">{detail}</span>}
                  </span>
                  {entry.running && <StatusDot tone="success">{texts.running}</StatusDot>}
                </AppLink>
              </li>
            );
          })}
        </ul>
      )}
    </HomeSection>
  );
}
