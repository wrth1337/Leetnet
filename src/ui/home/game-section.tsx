'use client';

import type { HomeGame } from '@/server/tournament-participation';
import { AppLink } from '@/ui/components/app-link';
import { ButtonLink } from '@/ui/components/button';
import { StatusDot } from '@/ui/components/status-dot';
import { useTexts } from '@/ui/i18n/language-provider';
import { TrophyIcon } from '@/ui/icons';
import { HomeSection } from './home-section';

// The next matches of whoever plays: the most pressing one with its next action, further ones below it. Without one
// the card is not there. `games` null: loading failed.
export function GameSection({ games }: { games: HomeGame[] | null }) {
  const texts = useTexts().home.games;
  if (games?.length === 0) return null;
  const [first, ...more] = games ?? [];
  const title = more.length === 0 ? texts.one : texts.other;
  if (!first) return <HomeSection id="home-games" title={title} failure={texts.loadFailed} />;
  return (
    <section className="home-game" aria-labelledby="home-games">
      <div className="home-game-main">
        <span className="home-game-icon" aria-hidden="true"><TrophyIcon /></span>
        <div className="home-card-text">
          <h2 className="home-card-label home-card-label-accent" id="home-games">{title}</h2>
          <span className="home-card-title">{first.title}</span>
          <span className="home-card-meta">{first.detail}</span>
        </div>
        <ButtonLink variant="primary" href={first.href}>{texts.action[first.action]}</ButtonLink>
      </div>
      {more.length > 0 && (
        <ul className="home-game-more" aria-labelledby="home-games">
          {more.map((game) => (
            <li key={game.key}>
              <AppLink className="home-schedule-link" href={game.href}>
                <span className="home-schedule-text">
                  <span className="home-schedule-title">{game.title}</span>
                  <span className="home-schedule-meta">{game.detail}</span>
                  {game.action === 'confirm' && <StatusDot tone="warning">{texts.confirm}</StatusDot>}
                </span>
              </AppLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
