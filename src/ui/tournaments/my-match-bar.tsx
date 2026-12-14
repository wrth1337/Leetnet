'use client';

import type { MouseEvent } from 'react';
import { groupName } from '@/domain/tournament-groups';
import { describeMatches } from '@/domain/tournament-matches';
import { placementLabel } from '@/domain/tournament-knockout';
import { otherSide, type NextStep } from '@/domain/tournament-results';
import type { TournamentDetail, TournamentState } from '@/domain/tournaments';
import { ButtonLink } from '@/ui/components/button';
import { useTexts } from '@/ui/i18n/language-provider';
import type { Texts } from '@/domain/i18n/texts';

type MatchStep = Extract<NextStep, { match: unknown }>;

// The next step of whoever plays, above the tree or the table (docs/design-system.md, "Tournament bracket").
export function MyMatchBar({ tournament, state, step, primary, matchLink }: {
  tournament: TournamentDetail;
  state: TournamentState;
  step: NextStep;
  // Whether its action is the primary one of the view.
  primary: boolean;
  matchLink: (id: string) => { href: string; onClick: (event: MouseEvent<HTMLAnchorElement>) => void };
}) {
  const allTexts = useTexts();
  const texts = allTexts.tournamentsBracket.myMatch;
  let text: string;
  let detail: string | null = null;
  let action: { label: string; match: string; own: boolean } | null = null;
  if (step.kind === 'placed') {
    const place = placementLabel(step.placement, allTexts.tournaments);
    text = state === 'finished' ? texts.result(place) : texts.out(place);
  } else if (step.kind === 'group-placed') {
    text = texts.out(allTexts.tournaments.labels.placeInGroup(step.place, groupName(step.group, allTexts.tournaments)));
  } else if (step.kind === 'wait-table') {
    text = texts.allPlayed;
    detail = texts.allPlayedDetail;
  } else if (step.kind === 'wait-knockout') {
    text = texts.groupsPlayed;
    detail = texts.groupsPlayedDetail;
  } else if (step.kind === 'withdrawn') {
    text = tournament.entryKind === 'team' ? texts.teamOut : texts.youOut;
  } else {
    ({ text, detail, action } = describeStep(tournament, step, allTexts));
  }
  return (
    <section className="my-match" aria-label={texts.title}>
      <div className="my-match-text">
        <h2>{texts.title}</h2>
        <p>{text}</p>
        {detail && <p className="my-match-detail">{detail}</p>}
      </div>
      {action && (
        <ButtonLink {...matchLink(action.match)} variant={action.own && primary ? 'primary' : undefined}>{action.label}</ButtonLink>
      )}
    </section>
  );
}

function describeStep(tournament: TournamentDetail, step: MatchStep, allTexts: Texts) {
  const texts = allTexts.tournamentsBracket.myMatch;
  const bracket = describeMatches(tournament, tournament.matches, tournament.entryCount, allTexts.tournaments);
  const { match } = step;
  const own = tournament.competitors.find((competitor) => competitor.mine)!;
  const opponent = bracket.nameOf(match, otherSide(match.homeEntryId === own.entryId ? 'home' : 'away'));
  const where = texts.where(bracket.numberOf(match), bracket.roundNameOf(match));
  const reported = match.report &&
    `${bracket.nameOf(match, 'home')} ${match.report.homeScore}\u00a0:\u00a0${match.report.awayScore} ${bracket.nameOf(match, 'away')}`;
  const look = (label = texts.view) => ({ label, match: match.id, own: false });
  const act = (label: string) => ({ label, match: match.id, own: true });
  switch (step.kind) {
    case 'report':
      return { text: texts.playing(opponent), detail: where, action: act(texts.report) };
    case 'confirm':
      return { text: texts.reported(reported!), detail: texts.isThatRight(where), action: act(texts.confirm) };
    case 'change':
      return { text: texts.disputes(opponent), detail: where, action: act(texts.change) };
    case 'wait-confirmation':
      return { text: texts.waitsFor(opponent), detail: texts.reported(reported!), action: look() };
    case 'disputed':
      return { text: texts.disputed, detail: where, action: look() };
    case 'captain':
      return {
        text: texts.captain(opponent), detail: texts.captainDetail(where),
        action: look(),
      };
    case 'wait-opponent':
      return { text: texts.waitOpponent, detail: where, action: null };
  }
}
