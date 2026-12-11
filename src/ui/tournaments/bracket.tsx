'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  isDecided, loserOf, matchState, matchStateLabel, roundKey, roundKeyLabel, winnerLeadsTo, winnerOf, type Side,
} from '@/domain/tournament-knockout';
import { describeMatches } from '@/domain/tournament-matches';
import type { TournamentDetail, TournamentMatch } from '@/domain/tournaments';
import { Segmented } from '@/ui/components/segmented';
import { Select } from '@/ui/components/select';
import { StatusDot } from '@/ui/components/status-dot';
import { CheckIcon } from '@/ui/icons';
import { startTime } from './start-time';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

export type MatchLink = (id: string) => { href: string; onClick: (event: MouseEvent<HTMLAnchorElement>) => void };

type Round = { key: string; label: string; round: number; thirdPlace: boolean; matches: TournamentMatch[] };

// One column per round. Under the narrow breakpoint one round shows at a time, chosen above.
export function Bracket({ tournament, matches, entryCount, now, selectedId, matchLink }: {
  tournament: TournamentDetail;
  matches: readonly TournamentMatch[];
  entryCount: number;
  now: number;
  selectedId?: string | null;
  // Without it the matches cannot be opened, as in the preview of a draw.
  matchLink?: MatchLink;
}) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.tournamentsBracket;
  const bracket = describeMatches(tournament, matches, entryCount, allTexts.tournaments);
  const rounds: Round[] = [];
  for (const match of bracket.ordered) {
    const key = roundKey(match, bracket.total);
    let round = rounds.find((entry) => entry.key === key);
    if (!round) {
      round = { key, label: roundKeyLabel(key, allTexts.tournaments), round: match.round, thirdPlace: match.thirdPlace, matches: [] };
      rounds.push(round);
    }
    round.matches.push(match);
  }
  // The round that is being played: the first with a match without a result.
  const current = (rounds.find((round) => round.matches.some((match) => !isDecided(match))) ?? rounds.at(-1))!.key;
  const [picked, setPicked] = useState<string | null>(null);
  const shown = rounds.some((round) => round.key === picked) ? picked! : current;
  const options = rounds.map((round) => ({ value: round.key, label: round.label }));

  // Opening the tree shows the chosen match, otherwise the round being played; later only a choice that is out of
  // sight moves it. The page itself never scrolls sideways.
  const tree = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    const area = tree.current;
    const chosen = area?.querySelector('[aria-current="true"]')?.closest('section');
    const column = chosen ?? (opened.current ? null : area?.querySelector('[data-current]'));
    if (!area || !column) return;
    const [outer, inner] = [area.getBoundingClientRect(), column.getBoundingClientRect()];
    if (!opened.current || inner.left < outer.left || inner.right > outer.right) area.scrollLeft += inner.left - outer.left;
    opened.current = true;
  }, [selectedId]);

  return (
    <>
      <div className="bracket-picker">
        {options.length > 3
          ? <Select id="bracket-round" label={texts.round} options={options} value={shown} onChange={setPicked} />
          : <Segmented label={texts.round} options={options} value={shown} onChange={setPicked} />}
      </div>
      <div className="bracket" ref={tree} tabIndex={0} role="group" aria-label={texts.tree}>
        {rounds.map((round) => {
          const time = bracket.timeOf(round.matches[0]!);
          // Byes leave their place empty, so every match stands between the two that lead to it.
          const places = round.thirdPlace ? 1 : 2 ** (bracket.total - round.round);
          const slots = Array.from({ length: places }, (_, position) =>
            round.matches.find((match) => match.position === position) ?? null);
          return (
            <section key={round.key} className="bracket-round" aria-labelledby={`round-${round.key}`}
              data-third={round.thirdPlace || undefined} data-chosen={round.key === shown || undefined}
              data-current={round.key === current || undefined}
              style={{ gridColumn: round.round, gridRow: round.thirdPlace ? 2 : 1 }}>
              <div className="bracket-round-head">
                <h2 id={`round-${round.key}`}>{round.label}</h2>
                {/* Kept without a time too, so the columns begin at the same height and the lines meet. */}
                <p aria-hidden={time ? undefined : true}>{time ? startTime(language, time, now) : '\u00a0'}</p>
              </div>
              <ol className="bracket-slots">
                {slots.map((match, position) => (match ? (
                  <li key={position} className="bracket-slot"
                    data-in={(!round.thirdPlace && matches.some((other) => !other.thirdPlace && other.round === match.round - 1
                      && Math.floor(other.position / 2) === match.position)) || undefined}
                    data-out={(!round.thirdPlace && round.round < bracket.total) || undefined}>
                    <MatchCard match={match} bracket={bracket} link={matchLink?.(match.id)} selected={match.id === selectedId} />
                  </li>
                ) : <li key={position} className="bracket-slot" aria-hidden="true" />))}
              </ol>
            </section>
          );
        })}
      </div>
    </>
  );
}

function MatchCard({ match, bracket, link, selected }: {
  match: TournamentMatch; bracket: ReturnType<typeof describeMatches>; link?: ReturnType<MatchLink>; selected: boolean;
}) {
  const allTexts = useTexts();
  const texts = allTexts.tournamentsBracket;
  const state = matchStateLabel(matchState(match), allTexts.tournaments);
  const winner = winnerOf(match);
  const loser = loserOf(match);
  const leadsTo = winnerLeadsTo(match, bracket.total, allTexts.tournaments);
  const side = (which: Side) => {
    const entryId = which === 'home' ? match.homeEntryId : match.awayEntryId;
    const score = which === 'home' ? match.homeScore : match.awayScore;
    const competitor = bracket.competitorOf(entryId);
    return (
      <span className="match-side" data-winner={(entryId !== null && entryId === winner) || undefined}
        data-loser={(entryId !== null && entryId === loser) || undefined} data-open={!competitor || undefined}>
        <span className="match-name">{bracket.nameOf(match, which)}</span>
        {competitor?.mine && <span className="match-mine">{texts.you}</span>}
        {competitor?.withdrawn && <span className="match-note">{texts.droppedOut}</span>}
        {entryId !== null && entryId === winner && <><CheckIcon /><span className="visually-hidden">{texts.winner}</span></>}
        {score !== null && <span className="match-score">{score}</span>}
        {match.walkover === which && <span className="match-note">{texts.walkover}</span>}
      </span>
    );
  };
  const content = (
    <>
      <span className="match-head">
        <span>{texts.match(bracket.numberOf(match))}</span>
        <StatusDot tone={state.tone}>{state.text}</StatusDot>
      </span>
      {side('home')}
      {side('away')}
    </>
  );
  return (
    <div className="match-frame">
      {link
        ? <a className="match" {...link} aria-current={selected ? 'true' : undefined}>{content}</a>
        : <div className="match">{content}</div>}
      {leadsTo && <p className="match-next">{leadsTo}</p>}
    </div>
  );
}
