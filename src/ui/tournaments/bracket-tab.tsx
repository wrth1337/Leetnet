'use client';

import { knockoutSize } from '@/domain/tournament-groups';
import { inPlayOrder, knockoutPlan } from '@/domain/tournament-knockout';
import { hasStarted, type TournamentDetail, type TournamentMatch } from '@/domain/tournaments';
import { EmptyState } from '@/ui/components/empty-state';
import { Notice } from '@/ui/components/notice';
import { Bracket } from './bracket';
import { MatchSplit, type MatchTabProps } from './match-split';
import { SeedingPreview } from './seeding-preview';

// The tree that does not exist yet: for a drawn knockout with the entries of the seeding, for a group stage with
// the places the groups will fill.
function plannedMatches(tournament: TournamentDetail, entryCount: number, order: readonly string[] | null): TournamentMatch[] {
  return inPlayOrder(knockoutPlan(entryCount, tournament.thirdPlace)).map((match, index) => ({
    id: `preview-${index}`,
    group: null, round: match.round, position: match.position, thirdPlace: match.thirdPlace,
    homeEntryId: order && match.home !== null ? order[match.home - 1]! : null,
    awayEntryId: order && match.away !== null ? order[match.away - 1]! : null,
    homeScore: null, awayScore: null, walkover: null, report: null, decidedAt: null, decidedBy: null,
  }));
}

// The tab "Turnierbaum": the tree with the detail of one match, and before the start of a knockout the leaders'
// preview of the draw.
export function BracketTab(props: MatchTabProps) {
  const { tournament, state, canManage, now, onChanged } = props;
  const matches = tournament.matches.filter((match) => match.group === null);
  if (matches.length > 0) {
    return (
      <MatchSplit {...props} tab="bracket" matches={matches}>
        {(matchLink, selectedId) => (
          <Bracket tournament={tournament} matches={matches} entryCount={tournament.entryCount} now={now}
            selectedId={selectedId} matchLink={matchLink} />
        )}
      </MatchSplit>
    );
  }
  if (state === 'cancelled' && !tournament.startedAt) return <EmptyState>Das Turnier wurde vor dem Start abgesagt.</EmptyState>;
  if (tournament.format === 'groups') {
    const size = knockoutSize(tournament, tournament.entryCount);
    return (
      <>
        <p>Die K.-o.-Phase beginnt, wenn alle Gruppenspiele gespielt sind.</p>
        <Bracket tournament={tournament} matches={plannedMatches(tournament, size, null)} entryCount={size} now={now} />
      </>
    );
  }
  if (!canManage || hasStarted(state)) return <EmptyState>Der Turnierbaum erscheint mit dem Start.</EmptyState>;
  if (tournament.seeding && state === 'closed') {
    const order = tournament.seeding;
    return (
      <SeedingPreview tournament={tournament} onChanged={onChanged}>
        <Bracket tournament={tournament} matches={plannedMatches(tournament, order.length, order)}
          entryCount={order.length} now={now} />
      </SeedingPreview>
    );
  }
  return <BeforeDraw tournament={tournament} open={state === 'open'} />;
}

// What a leader reads before there is a valid draw.
export function BeforeDraw({ tournament, open }: { tournament: TournamentDetail; open: boolean }) {
  if (tournament.seedingOutdated) return <Notice kind="info">Die Teilnehmer haben sich geändert. Lose neu aus.</Notice>;
  return <EmptyState>{open ? 'Ausgelost wird, sobald die Anmeldung geschlossen ist.' : 'Noch nicht ausgelost.'}</EmptyState>;
}
