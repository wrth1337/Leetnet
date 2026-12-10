'use client';

import type { ReactNode, Ref } from 'react';
import { matchTab, type MatchTab } from '@/domain/tournament-groups';
import { nextStep } from '@/domain/tournament-results';
import type { TournamentDetail, TournamentMatch, TournamentState } from '@/domain/tournaments';
import { useListSelection } from '@/ui/components/use-list-selection';
import type { MatchLink } from './bracket';
import { MatchPanel } from './match-panel';
import { MyMatchBar } from './my-match-bar';

export type MatchTabProps = {
  tournament: TournamentDetail;
  state: TournamentState;
  canManage: boolean;
  viewerId: string;
  now: number;
  onChanged: () => void;
};

// The matches of one tab next to the detail of the chosen one, below "Dein Spiel".
export function MatchSplit({ tournament, state, canManage, viewerId, now, onChanged, tab, matches, children }: MatchTabProps & {
  tab: MatchTab;
  // The matches this tab shows.
  matches: readonly TournamentMatch[];
  children: (matchLink: MatchLink, selectedId: string | null) => ReactNode;
}) {
  const base = `/tournaments/${tournament.id}`;
  const selection = useListSelection(matches, `${base}/${tab}`, 'match');
  const { selected } = selection;
  const step = nextStep(state, tournament, viewerId);
  // With the own match open, its actions are in the panel.
  const showStep = step && !('match' in step && step.match.id === selected?.id);
  // A match of another tab is a link there.
  const stepLink = (id: string) => {
    if (matches.some((match) => match.id === id)) return selection.rowLink(id);
    const match = tournament.matches.find((entry) => entry.id === id)!;
    return { href: `${base}/${matchTab(tournament.format, match.group)}?match=${id}`, onClick: () => {} };
  };
  return (
    <>
      {showStep && (
        <MyMatchBar tournament={tournament} state={state} step={step} primary={!selected} matchLink={stepLink} />
      )}
      <div className="bracket-split" data-view={selected ? 'detail' : 'tree'}>
        <div className="bracket-area" ref={selection.listRef as unknown as Ref<HTMLDivElement>} tabIndex={-1}>
          {children(selection.rowLink, selected?.id ?? null)}
        </div>
        {selected && (
          <MatchPanel tournament={tournament} match={selected} viewerId={viewerId} state={state} canManage={canManage}
            now={now} headingRef={selection.headingRef} back={selection.back} onClose={selection.close}
            onChanged={onChanged} />
        )}
      </div>
    </>
  );
}
