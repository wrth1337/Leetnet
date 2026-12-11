import type { DayTournament } from '@/domain/tournament-programme';
import { formatClock } from '@/domain/time-format';
import { AppLink } from '@/ui/components/app-link';
import { StatusDot } from '@/ui/components/status-dot';
import { TrophyIcon } from '@/ui/icons';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

// The tournaments of one day side by side, each with its times of that day. A tile opens its tournament.
export function DayTournaments({ dayKey, tournaments }: { dayKey: string; tournaments: DayTournament[] }) {
  const language = useLanguage();
  const texts = useTexts().schedule;
  if (tournaments.length === 0) return null;
  const headingId = `schedule-tournaments-${dayKey}`;
  return (
    <div className="schedule-tournaments">
      <h3 id={headingId}>{texts.tournaments}</h3>
      <ul className="schedule-tournament-list" aria-labelledby={headingId}>
        {tournaments.map((tournament) => (
          <li className="schedule-tournament" data-state={tournament.state} key={tournament.id}>
            <h4><AppLink href={`/tournaments/${tournament.id}`}><TrophyIcon />{tournament.title}</AppLink></h4>
            <ul className="schedule-rounds">
              {tournament.times.map((time) => (
                <li data-state={time.state} key={time.id}>
                  <span className="schedule-round-time">{formatClock(language, new Date(time.startsAt))}</span>
                  <span>{time.label}</span>
                  {time.state === 'running' && <StatusDot tone="success">{texts.running}</StatusDot>}
                  {time.state === 'past' && <span className="visually-hidden">{texts.past}</span>}
                </li>
              ))}
            </ul>
            {tournament.location && <p className="schedule-location">{tournament.location}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
