import type { HomeGame } from '@/server/tournament-participation';
import { AppLink } from '@/ui/components/app-link';
import { ButtonLink } from '@/ui/components/button';
import { StatusDot } from '@/ui/components/status-dot';
import { ChevronRightIcon, ForwardIcon, TrophyIcon } from '@/ui/icons';
import { HomeSection } from './home-section';

// The next matches of whoever plays. Without one the section is not there. `games` null: loading failed.
export function GameSection({ games }: { games: HomeGame[] | null }) {
  if (games?.length === 0) return null;
  return (
    <HomeSection id="home-games" title="Deine Spiele"
      actions={<ButtonLink variant="ghost" size="sm" href="/tournaments">Alle Turniere<ForwardIcon /></ButtonLink>}
      failure={games ? null : 'Deine Spiele konnten nicht geladen werden.'}>
      <ul className="home-schedule" aria-labelledby="home-games">
        {games?.map((game) => (
          <li key={game.key}>
            <AppLink className="home-schedule-link" href={game.href}>
              <span className="home-tile" aria-hidden="true"><TrophyIcon /></span>
              <span className="home-schedule-text">
                <span className="home-schedule-title">{game.title}</span>
                <span className="home-schedule-meta">{game.detail}</span>
                {game.confirm && <StatusDot tone="warning">Ergebnis bestätigen</StatusDot>}
              </span>
              <ChevronRightIcon />
            </AppLink>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}
