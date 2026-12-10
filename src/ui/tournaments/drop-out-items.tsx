'use client';

import { dropOutProblem, reinstateProblem } from '@/domain/tournament-corrections';
import type { Competitor, TournamentMatch, TournamentState } from '@/domain/tournaments';
import { ForbiddenIcon, CheckIcon } from '@/ui/icons';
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
  if (reinstateProblem(state, competitor, knockoutStarted) === null) {
    return (
      <li>
        <button type="button" onClick={() => onReinstate(competitor.entryId)}><CheckIcon />Ausscheiden zurücknehmen</button>
      </li>
    );
  }
  if (dropOutProblem(state, competitor, matches) !== null) return null;
  return (
    <li>
      <button type="button" className="menu-danger" onClick={() => onConfirm({
        intent: 'drop-out', fields: { entryId: competitor.entryId }, title: 'Ausscheiden lassen',
        confirmLabel: 'Ausscheiden lassen', danger: true,
        question: (
          <>
            <strong>{competitor.name}</strong> ausscheiden lassen? Das offene und jedes weitere Spiel gewinnt der
            Gegner kampflos. Gespielte Ergebnisse bleiben.
          </>
        ),
      })}><ForbiddenIcon />Ausscheiden lassen</button>
    </li>
  );
}
