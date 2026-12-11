'use client';

import { dropOutProblem, reinstateProblem } from '@/domain/tournament-corrections';
import type { Competitor, TournamentMatch, TournamentState } from '@/domain/tournaments';
import { ForbiddenIcon, CheckIcon } from '@/ui/icons';
import { useTexts } from '@/ui/i18n/language-provider';
import { boldValues } from '@/ui/i18n/template';
import type { Confirmation } from './tournament-dialogs';

// The entries of a leader's row menu after the start: let an entry drop out, or take that back.
export function DropOutItems({ state, knockoutStarted, competitor, matches, onConfirm, onReinstate }: {
  state: TournamentState;
  // Whether the knockout of a group stage has started.
  knockoutStarted: boolean;
  competitor: Competitor;
  matches: readonly TournamentMatch[];
  onConfirm: (confirmation: Confirmation) => void;
  onReinstate: (entryId: string) => void;
}) {
  const texts = useTexts().tournamentsBracket.dropOut;
  if (reinstateProblem(state, competitor, knockoutStarted) === null) {
    return (
      <li>
        <button type="button" onClick={() => onReinstate(competitor.entryId)}><CheckIcon />{texts.reinstate}</button>
      </li>
    );
  }
  if (dropOutProblem(state, competitor, matches) !== null) return null;
  return (
    <li>
      <button type="button" className="menu-danger" onClick={() => onConfirm({
        intent: 'drop-out', fields: { entryId: competitor.entryId }, title: texts.title,
        confirmLabel: texts.label, danger: true,
        question: (
          <>
            {boldValues(texts.question, competitor.name)}
          </>
        ),
      })}><ForbiddenIcon />{texts.label}</button>
    </li>
  );
}
