import type { loadHomeSchedule } from '@/server/schedule';
import { AppLink } from '@/ui/components/app-link';
import { ButtonLink } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { StatusDot } from '@/ui/components/status-dot';
import { ChevronRightIcon, ForwardIcon, ScheduleIcon, TrophyIcon } from '@/ui/icons';
import { HomeSection } from './home-section';

type HomeSchedule = Awaited<ReturnType<typeof loadHomeSchedule>>;

function Entries({ entries, labelledBy }: { entries: HomeSchedule['entries']; labelledBy: string }) {
  return (
    <ul className="home-schedule" aria-labelledby={labelledBy}>
      {entries.map((entry) => (
        <li key={entry.id}>
          <AppLink className="home-schedule-link" href={entry.tournamentId ? `/tournaments/${entry.tournamentId}` : '/schedule'}>
            <span className="home-tile" aria-hidden="true">{entry.tournamentId ? <TrophyIcon /> : <ScheduleIcon />}</span>
            <span className="home-schedule-text">
              <span className="home-schedule-title">{entry.title}</span>
              <span className="home-schedule-meta">{entry.location ? `${entry.time} · ${entry.location}` : entry.time}</span>
              {entry.running && <StatusDot tone="success">Läuft</StatusDot>}
            </span>
            <ChevronRightIcon />
          </AppLink>
        </li>
      ))}
    </ul>
  );
}

// What is running and what comes next, the tournaments below the programme of the organisers. `schedule` null: loading
// failed.
export function ScheduleSection({ schedule }: { schedule: HomeSchedule | null }) {
  const programme = schedule?.entries.filter((entry) => !entry.tournamentId) ?? [];
  const tournaments = schedule?.entries.filter((entry) => entry.tournamentId) ?? [];
  return (
    <HomeSection id="home-schedule" title="Programm"
      actions={<ButtonLink variant="ghost" size="sm" href="/schedule">Ganzes Programm<ForwardIcon /></ButtonLink>}
      failure={schedule ? null : 'Das Programm konnte nicht geladen werden.'}>
      {schedule?.entries.length === 0 && (
        <EmptyState compact>{schedule.total === 0 ? 'Kein Programm eingetragen.' : 'Kein weiterer Programmpunkt geplant.'}</EmptyState>
      )}
      {programme.length > 0 && <Entries entries={programme} labelledBy="home-schedule" />}
      {tournaments.length > 0 && (
        <>
          <h3 className="home-schedule-heading" id="home-schedule-tournaments">Turniere</h3>
          <Entries entries={tournaments} labelledBy="home-schedule-tournaments" />
        </>
      )}
    </HomeSection>
  );
}
