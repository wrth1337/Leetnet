'use client';

import {
  formatLabel, groupTournaments, participantCount, stateLabel, tournamentState, type TournamentList,
} from '@/domain/tournaments';
import { AppLink } from '@/ui/components/app-link';
import { Button, ButtonLink } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { Notice } from '@/ui/components/notice';
import { StatusDot } from '@/ui/components/status-dot';
import { useServerClock } from '@/ui/components/use-server-clock';
import { ViewHeader } from '@/ui/components/view-header';
import { PlusIcon, TrophyIcon } from '@/ui/icons';
import { useRealtimeEvent } from '@/ui/realtime/connection';
import { useLiveData } from '@/ui/realtime/use-live-data';
import { startTime } from './start-time';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

// All tournaments in sections. It loads again whenever the server signals a change and after a lost connection.
export function TournamentListView({ initial }: { initial: TournamentList | null }) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.tournaments;
  const { data, failed, reload } = useLiveData<TournamentList>('/tournaments/list');
  useRealtimeEvent(['tournaments:changed'], () => void reload());
  const list = data ?? initial;
  const now = useServerClock(list?.now ?? new Date(0).toISOString());

  return (
    <>
      <ViewHeader title={texts.list.title}
        action={list?.canManage && <ButtonLink variant="primary" href="/tournaments/new"><PlusIcon />{texts.list.create}</ButtonLink>} />
      {list === null ? (
        <EmptyState kind="error" action={<Button type="button" onClick={() => void reload()}>{texts.list.retry}</Button>}>
          {texts.list.loadFailed}
        </EmptyState>
      ) : (
        <>
          {failed && <Notice kind="error">{texts.list.refreshFailed}</Notice>}
          {list.tournaments.length === 0 && (
            <EmptyState title={texts.list.noneTitle}
              action={list.canManage && <ButtonLink href="/tournaments/new"><PlusIcon />{texts.list.create}</ButtonLink>}>
              {texts.list.none}
            </EmptyState>
          )}
          {groupTournaments(list.tournaments, now, texts).map((section) => (
            <section className="tournament-section" key={section.key} aria-labelledby={`tournaments-${section.key}`}>
              <h2 id={`tournaments-${section.key}`}>{section.heading}</h2>
              <ul className="tournament-list">
                {section.tournaments.map((tournament) => {
                  const state = stateLabel(tournamentState(tournament, now), tournament, texts);
                  return (
                    <li className="tournament-row" key={tournament.id}>
                      <span className="tournament-tile" aria-hidden="true"><TrophyIcon /></span>
                      <div className="tournament-row-text">
                        <h3><AppLink href={`/tournaments/${tournament.id}`}>{tournament.title}</AppLink></h3>
                        <p>
                          {formatLabel(tournament.format, texts)} · {participantCount(tournament, texts)} · {startTime(language, tournament.startsAt, now)}
                        </p>
                      </div>
                      <p className="tournament-row-state">
                        <StatusDot tone={state.tone}>{state.text}</StatusDot>
                        {tournament.joined && <span>{texts.list.youPlay}</span>}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </>
  );
}
