'use client';

import type { MouseEvent } from 'react';
import { groupName } from '@/domain/tournament-groups';
import { describeMatches } from '@/domain/tournament-matches';
import { placementLabel } from '@/domain/tournament-knockout';
import { otherSide, type NextStep } from '@/domain/tournament-results';
import type { TournamentDetail, TournamentState } from '@/domain/tournaments';
import { ButtonLink } from '@/ui/components/button';

type MatchStep = Extract<NextStep, { match: unknown }>;

// The next step of whoever plays, above the tree or the table (docs/design-system.md, "Turnierbaum").
export function MyMatchBar({ tournament, state, step, primary, matchLink }: {
  tournament: TournamentDetail;
  state: TournamentState;
  step: NextStep;
  // Whether its action is the primary one of the view.
  primary: boolean;
  matchLink: (id: string) => { href: string; onClick: (event: MouseEvent<HTMLAnchorElement>) => void };
}) {
  let text: string;
  let detail: string | null = null;
  let action: { label: string; match: string; own: boolean } | null = null;
  if (step.kind === 'placed') {
    const place = placementLabel(step.placement);
    text = state === 'finished' ? `Dein Ergebnis: ${place}` : `Ausgeschieden · ${place}`;
  } else if (step.kind === 'group-placed') {
    text = `Ausgeschieden · ${step.place}. in ${groupName(step.group)}`;
  } else if (step.kind === 'wait-table') {
    text = 'Du hast alle Spiele gespielt.';
    detail = 'Dein Platz steht fest, wenn alle Spiele beendet sind.';
  } else if (step.kind === 'wait-knockout') {
    text = 'Deine Gruppenspiele sind gespielt.';
    detail = 'Wer weiterkommt, steht mit dem Start der K.-o.-Phase fest.';
  } else if (step.kind === 'withdrawn') {
    text = tournament.entryKind === 'team' ? 'Dein Team ist ausgeschieden.' : 'Du bist ausgeschieden.';
  } else {
    ({ text, detail, action } = describeStep(tournament, step));
  }
  return (
    <section className="my-match" aria-label="Dein Spiel">
      <div className="my-match-text">
        <h2>Dein Spiel</h2>
        <p>{text}</p>
        {detail && <p className="my-match-detail">{detail}</p>}
      </div>
      {action && (
        <ButtonLink {...matchLink(action.match)} variant={action.own && primary ? 'primary' : undefined}>{action.label}</ButtonLink>
      )}
    </section>
  );
}

function describeStep(tournament: TournamentDetail, step: MatchStep) {
  const bracket = describeMatches(tournament, tournament.matches, tournament.entryCount);
  const { match } = step;
  const own = tournament.competitors.find((competitor) => competitor.mine)!;
  const opponent = bracket.nameOf(match, otherSide(match.homeEntryId === own.entryId ? 'home' : 'away'));
  const where = `Spiel ${bracket.numberOf(match)} · ${bracket.roundNameOf(match)}`;
  const reported = match.report &&
    `${bracket.nameOf(match, 'home')} ${match.report.homeScore}\u00a0:\u00a0${match.report.awayScore} ${bracket.nameOf(match, 'away')}`;
  const look = (label = 'Spiel ansehen') => ({ label, match: match.id, own: false });
  const act = (label: string) => ({ label, match: match.id, own: true });
  switch (step.kind) {
    case 'report':
      return { text: `Du spielst gegen ${opponent}.`, detail: where, action: act('Ergebnis melden') };
    case 'confirm':
      return { text: `Gemeldet: ${reported}`, detail: `${where}. Stimmt das?`, action: act('Ergebnis bestätigen') };
    case 'change':
      return { text: `${opponent} widerspricht deiner Meldung.`, detail: where, action: act('Meldung ändern') };
    case 'wait-confirmation':
      return { text: `Wartet auf die Bestätigung von ${opponent}.`, detail: `Gemeldet: ${reported}`, action: look() };
    case 'disputed':
      return { text: 'Das Ergebnis ist strittig. Die Turnierleitung entscheidet.', detail: where, action: look() };
    case 'captain':
      return {
        text: `Ihr spielt gegen ${opponent}.`, detail: `${where}. Ergebnisse meldet und bestätigt euer Kapitän.`,
        action: look(),
      };
    case 'wait-opponent':
      return { text: 'Du wartest auf deinen nächsten Gegner.', detail: where, action: null };
  }
}
