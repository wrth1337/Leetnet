'use client';

import type { HomeGame } from '@/server/tournament-participation';
import { AppLink } from '@/ui/components/app-link';
import { ButtonLink } from '@/ui/components/button';
import { StatusDot } from '@/ui/components/status-dot';
import { useTexts } from '@/ui/i18n/language-provider';
import { ChevronRightIcon, ForwardIcon, TrophyIcon } from '@/ui/icons';
import { HomeSection } from './home-section';

// The next matches of whoever plays. Without one the section is not there. `games` null: loading failed.
export function GameSection({ games }: { games: HomeGame[] | null }) {
  const texts = useTexts().home.games;
  if (games?.length === 0) return null;
  return (
    <HomeSection id="home-games" title={texts.title}
      actions={<ButtonLink variant="ghost" size="sm" href="/tournaments">{texts.all}<ForwardIcon /></ButtonLink>}
      failure={games ? null : texts.loadFailed}>
      <ul className="home-schedule" aria-labelledby="home-games">
        {games?.map((game) => (
          <li key={game.key}>
            <AppLink className="home-schedule-link" href={game.href}>
              <span className="home-tile" aria-hidden="true"><TrophyIcon /></span>
              <span className="home-schedule-text">
                <span className="home-schedule-title">{game.title}</span>
                <span className="home-schedule-meta">{game.detail}</span>
                {game.confirm && <StatusDot tone="warning">{texts.confirm}</StatusDot>}
              </span>
              <ChevronRightIcon />
            </AppLink>
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}
