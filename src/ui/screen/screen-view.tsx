'use client';

// The projector view: turns through the slides, follows changes and keeps the picture on without controls.
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { formatFileSize } from '@/domain/file-size';
import { localeOf, type Language } from '@/domain/i18n/languages';
import { formatClock } from '@/domain/time-format';
import { logoAddress } from '@/domain/party-logo';
import {
  nextSlideKey, screenReloadSeconds, screenSlides, type ScreenData, type ScreenFigures, type ScreenSlide as Slide,
} from '@/domain/screen';
import type { ScreenTournament } from '@/domain/screen-tournaments';
import { AppLink } from '@/ui/components/app-link';
import { Button } from '@/ui/components/button';
import { ScreenMatches, ScreenResults, ScreenTables, ScreenTree } from '@/ui/components/screen-board';
import { ScreenBar, ScreenDocument, ScreenEntry, ScreenSlide, ScreenTiles, type ScreenFigure } from '@/ui/components/screen-slide';
import { useServerClock } from '@/ui/components/use-server-clock';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';
import { Markdown } from '@/ui/markdown';
import { usePartyLogoVersion } from '@/ui/party-logo';
import { useRealtimeEvent } from '@/ui/realtime/connection';
import { useOnlineCount } from '@/ui/realtime/presence';
import { useLiveData } from '@/ui/realtime/use-live-data';
import { useIdle, useWakeLock, useFullscreen } from './use-presentation';

export function ScreenView({ initial, partyName }: { initial: ScreenData | null; partyName: string | null }) {
  const texts = useTexts();
  const language = useLanguage();
  const router = useRouter();
  const logo = usePartyLogoVersion();
  const { data, failed, forbidden, reload } = useLiveData<ScreenData>('/screen/data');
  const screen = data ?? initial;

  // Announcements signal as entries of the bell.
  useRealtimeEvent(['schedule:changed', 'tournaments:changed', 'notifications:changed', 'polls:changed'], () => void reload());
  useEffect(() => {
    const timer = window.setInterval(() => void reload(), screenReloadSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [reload]);
  // The right was taken away or the view switched off: the page itself says which.
  useEffect(() => { if (forbidden) router.refresh(); }, [forbidden, router]);

  // Who is online follows the live list; the server's number only bridges the time until it has arrived.
  const onlineNow = useOnlineCount();
  const figures = screen?.figures ? {
    ...screen.figures, online: screen.figures.online === null ? null : onlineNow ?? screen.figures.online,
  } : null;
  const slides = screen ? screenSlides({ ...screen, figures }) : [];
  const keys = slides.map((slide) => slide.key);
  const [chosen, setChosen] = useState<string | null>(null);
  const slide = slides.find((candidate) => candidate.key === chosen) ?? slides[0];
  const upcoming = nextSlideKey(keys, slide?.key ?? null);
  const seconds = screen?.slideSeconds;
  // Reloading does not restart the time of the slide that is shown.
  useEffect(() => {
    if (!upcoming || !seconds) return;
    const timer = window.setTimeout(() => setChosen(upcoming), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [slide?.key, upcoming, seconds]);

  const idle = useIdle();
  useWakeLock();
  const fullscreen = useFullscreen();
  const name = partyName ?? texts.common.unavailablePartyName;

  return (
    <main className={idle ? 'screen screen-idle' : 'screen'} id="start" tabIndex={-1}>
      <header className="screen-head">
        <span className="screen-party">
          {logo !== null && <img className="screen-logo" src={logoAddress(logo)} alt="" />}
          {name}
        </span>
        {screen && <Clock serverTime={screen.serverTime} language={language} />}
      </header>
      <div className="screen-stage">
        {slide ? <SlideContent key={slide.key} slide={slide} />
          : <p className="screen-empty">{failed ? texts.screen.loadFailed : null}</p>}
      </div>
      {figures && screen?.bar && <Totals figures={figures} />}
      <div className="screen-controls" role="group" aria-label={texts.screen.controls}>
        <AppLink className="button button-secondary" href="/">{texts.screen.back}</AppLink>
        {fullscreen.available && (
          <Button variant="primary" type="button" onClick={fullscreen.toggle}>
            {fullscreen.active ? texts.screen.leaveFullscreen : texts.screen.enterFullscreen}
          </Button>
        )}
      </div>
    </main>
  );
}

// Its own component, as the clock ticks on its own.
function Clock({ serverTime, language }: { serverTime: string; language: ReturnType<typeof useLanguage> }) {
  const now = useServerClock(serverTime);
  return <time className="screen-clock">{formatClock(language, new Date(now))}</time>;
}

function numberOf(language: Language) {
  return new Intl.NumberFormat(localeOf(language));
}

// The totals that are switched on, with the words of the slide or of the bar.
function Totals({ figures }: { figures: ScreenFigures }) {
  const texts = useTexts().screen;
  const number = numberOf(useLanguage());
  const { online, messages, participants } = figures;
  const items: ScreenFigure[] = [];
  if (online !== null) items.push({ key: 'online', value: number.format(online), label: texts.bar.online });
  if (messages !== null) items.push({ key: 'messages', value: number.format(messages), label: texts.bar.messages(messages) });
  items.push({ key: 'participants', value: number.format(participants), label: texts.bar.participants });
  return <ScreenBar label={texts.totals} figures={items} />;
}

function FiguresSlide({ figures }: { figures: ScreenFigures }) {
  const texts = useTexts().screen;
  const language = useLanguage();
  const number = numberOf(language);
  const { online, messages, participants, files } = figures;
  const items: ScreenFigure[] = [];
  if (online !== null) items.push({ key: 'online', value: number.format(online), label: texts.tiles.online });
  if (messages !== null) items.push({ key: 'messages', value: number.format(messages), label: texts.tiles.messages(messages) });
  items.push({ key: 'participants', value: number.format(participants), label: texts.tiles.participants });
  if (files) {
    items.push({
      key: 'files', value: number.format(files.count), label: texts.tiles.files(files.count),
      detail: formatFileSize(language, files.bytes),
    });
  }
  return (
    <ScreenSlide label={texts.figures}>
      <ScreenTiles figures={items} />
    </ScreenSlide>
  );
}

function TournamentSlide({ tournament }: { tournament: ScreenTournament }) {
  const texts = useTexts().screen;
  const thirdPlace = useTexts().tournaments.labels.rounds.third_place;
  const { title, stage, board } = tournament;
  const words = texts.tournament;
  return (
    <ScreenSlide label={`${words.label} · ${stage}`} heading={title}>
      {board.kind === 'tree' && (
        <ScreenTree words={words} rounds={board.rounds.map((round) => ({
          ...round, thirdPlace: round.thirdPlace && { label: thirdPlace, match: round.thirdPlace },
        }))} />
      )}
      {board.kind === 'round' && <ScreenMatches label={stage} matches={board.matches} words={words} />}
      {board.kind === 'tables' && (board.tables.length === 0
        ? <p className="screen-empty">{words.noAttempts}</p>
        : <ScreenTables label={stage} tables={board.tables} more={board.more > 0 ? texts.more(board.more) : null}
            columns={(['place', 'name', ...board.columns] as const).map((column) => texts.columns[column])} />)}
    </ScreenSlide>
  );
}

function SlideContent({ slide }: { slide: Slide }) {
  const texts = useTexts().screen;
  if (slide.kind === 'figures') return <FiguresSlide figures={slide.figures} />;
  if (slide.kind === 'page') {
    return (
      <ScreenSlide label={texts.page} heading={slide.page.title}>
        <ScreenDocument cut={texts.pageCut}><Markdown source={slide.page.body} images={slide.page.images} plain /></ScreenDocument>
      </ScreenSlide>
    );
  }
  if (slide.kind === 'tournament') return <TournamentSlide tournament={slide.tournament} />;
  if (slide.kind === 'results') {
    return (
      <ScreenSlide label={texts.results}>
        <ScreenResults label={texts.results} winner={texts.tournament.winner} results={slide.results} />
      </ScreenSlide>
    );
  }
  if (slide.kind === 'announcement') {
    const { title, excerpt, authorName, publishedAge } = slide.announcement;
    return (
      <ScreenSlide label={texts.announcement}>
        <ScreenEntry title={title} meta={`${authorName} · ${publishedAge}`}>{excerpt}</ScreenEntry>
      </ScreenSlide>
    );
  }
  if (slide.kind === 'poll') {
    const { question, options, voters, endsLabel } = slide.poll;
    return (
      <ScreenSlide label={texts.poll.label}>
        <ScreenEntry title={question} options={options}
          meta={[texts.poll.voters(voters), endsLabel && texts.poll.ends(endsLabel), texts.poll.hint].filter(Boolean).join(' · ')} />
      </ScreenSlide>
    );
  }
  const { now, next } = slide;
  return (
    <ScreenSlide label={texts.programme} columns={Boolean(now && next)}>
      {now && (
        <ScreenEntry overline={texts.now} title={now.titles}
          more={now.more > 0 ? texts.more(now.more) : null} meta={now.detail} />
      )}
      {next && (
        <ScreenEntry overline={`${texts.next} · ${next.startsIn}`} title={next.title}
          meta={[next.time, next.location].filter(Boolean).join(' · ')} />
      )}
    </ScreenSlide>
  );
}
