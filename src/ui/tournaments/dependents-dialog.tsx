'use client';

import { describeMatches } from '@/domain/tournament-matches';
import { winnerOf } from '@/domain/tournament-knockout';
import type { TournamentDetail, TournamentMatch } from '@/domain/tournaments';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, useAction } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';
import { useTexts } from '@/ui/i18n/language-provider';
import type { Texts } from '@/domain/i18n/texts';
import { changeForm, previewChange, type TreeChange } from './tree-change';

type Props = { tournament: TournamentDetail; onClose: () => void; onChanged: () => void };

// Names the matches that lose a report or a result before anything happens. The list follows the live data.
export function DependentsDialog({ change, ...props }: Props & { change: TreeChange | null }) {
  const texts = useTexts().tournamentsBracket.dependents;
  return (
    <Dialog open={change !== null}
      title={change?.kind === 'reinstate' ? texts.reinstateTitle : texts.correctTitle} onClose={props.onClose}>
      {change && <DependentsBody change={change} {...props} />}
    </Dialog>
  );
}

function DependentsBody({ change, tournament, onClose, onChanged }: Props & { change: TreeChange }) {
  const allTexts = useTexts();
  const texts = allTexts.tournamentsBracket.dependents;
  const { state, run } = useAction<unknown>(`/tournaments/${tournament.id}/actions`, () => {
    onChanged();
    onClose();
  }, { reload: onChanged });
  const { settled, dependents } = previewChange(tournament, change);
  const bracket = describeMatches(tournament, tournament.matches, tournament.entryCount, allTexts.tournaments);
  const nameOf = (entryId: string | null) => bracket.competitorOf(entryId)?.name;
  const busy = state.kind === 'saving' || state.kind === 'done';

  async function submit() {
    await run(changeForm(change, dependents));
    // After a rejection the list shows the new state.
    onChanged();
  }

  let summary: string;
  if (change.kind === 'reinstate') {
    summary = texts.reinstated(nameOf(change.entryId));
  } else {
    const target = settled.find(({ match }) => match.id === change.matchId)!;
    const [before, after] = [nameOf(winnerOf(target.match)), nameOf(winnerOf(target.next))];
    if (target.match.group !== null) summary = texts.recalculated;
    else summary = before === after ? texts.stays(after) : texts.advances(after, before);
  }

  return (
    <>
      <p>{summary}</p>
      {dependents.length === 0 ? <p>{texts.none}</p> : (
        <>
          <p>{texts.lose}</p>
          <ul className="dependent-matches">
            {dependents.map(({ match }) => (
              <li key={match.id}>
                <strong>{texts.matchTitle(bracket.numberOf(match), bracket.roundNameOf(match))}</strong>
                <span>{texts.versus(bracket.nameOf(match, 'home'), bracket.nameOf(match, 'away'), describeOutcome(match, texts))}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={busy} onClick={onClose}>{texts.cancel}</Button>
        <Button variant={dependents.length > 0 ? 'danger' : 'primary'} type="button" disabled={busy} onClick={() => void submit()}>
          {change.kind === 'reinstate' ? texts.reinstate : texts.correct}
        </Button>
      </Actions>
    </>
  );
}

function describeOutcome(
  { homeScore, awayScore, walkover, report }: TournamentMatch, texts: Texts['tournamentsBracket']['dependents'],
) {
  if (walkover) return texts.walkover;
  if (homeScore !== null) return texts.result(homeScore, awayScore);
  return texts.reported(report!.homeScore, report!.awayScore);
}
