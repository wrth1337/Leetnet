import {
  dependentsOf, settleTournament, type Override, type SettledMatch,
} from '@/domain/tournament-corrections';
import type { TournamentDetail, TournamentMatch } from '@/domain/tournaments';
import { intentForm } from '@/ui/components/dialog-action';

// A change that can empty later matches: a corrected result, or a drop-out taken back.
export type TreeChange =
  | { kind: 'correct'; matchId: string; homeScore: number; awayScore: number }
  | { kind: 'reinstate'; entryId: string };

// The same calculation as on the server: what the change would do to the matches as they are shown.
export function previewChange(tournament: TournamentDetail, change: TreeChange) {
  const entries = tournament.competitors.map((entry) =>
    (change.kind === 'reinstate' && entry.entryId === change.entryId
      ? { ...entry, withdrawn: false, withdrawnInGroups: false } : entry));
  const override: Override | undefined = change.kind === 'correct' ? change : undefined;
  const settled = settleTournament({ ...tournament, entries }, tournament.matches, override);
  return { settled, dependents: dependentsOf(settled, override?.matchId) };
}

export function changeForm(change: TreeChange, dependents: readonly SettledMatch<TournamentMatch>[]) {
  const form = intentForm(change.kind);
  if (change.kind === 'correct') {
    form.set('matchId', change.matchId);
    form.set('homeScore', String(change.homeScore));
    form.set('awayScore', String(change.awayScore));
  } else {
    form.set('entryId', change.entryId);
  }
  form.set('dependents', dependents.map(({ match }) => match.id).join(','));
  return form;
}
