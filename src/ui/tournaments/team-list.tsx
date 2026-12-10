'use client';

import { settledPlaces } from '@/domain/tournament-groups';
import { joinProblem, teamStatusLabel, isComplete } from '@/domain/tournament-teams';
import { hasStarted, type TournamentDetail, type TournamentState } from '@/domain/tournaments';
import { Button } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { Notice } from '@/ui/components/notice';
import { RowMenu } from '@/ui/components/row-menu';
import { StatusDot } from '@/ui/components/status-dot';
import { PlusIcon, TrashIcon } from '@/ui/icons';
import { rulesOf, type TeamPicker } from './team-dialogs';
import { DropOutItems } from './drop-out-items';
import { dissolveQuestion, MemberList, useTeamAction } from './team-parts';
import type { Confirmation } from './tournament-dialogs';

// The tab "Teams": every team with its members; open ones can be joined, and leaders step in.
export function TeamList({ tournament, state, canManage, onChanged, onPick, onConfirm, onReinstate }: {
  tournament: TournamentDetail;
  state: TournamentState;
  canManage: boolean;
  onChanged: () => void;
  onPick: (picker: TeamPicker) => void;
  onConfirm: (confirmation: Confirmation) => void;
  onReinstate: (entryId: string) => void;
}) {
  const { saving, error, send } = useTeamAction(tournament.id, onChanged);
  const leads = canManage && state !== 'cancelled';
  const settled = settledPlaces(tournament, state);
  return (
    <section aria-label="Teams" className="tournament-participants">
      {error && <Notice kind="error">{error}</Notice>}
      {tournament.teams.length === 0 && <EmptyState>Noch keine Teams.</EmptyState>}
      {tournament.teams.map((team) => {
        const problem = joinProblem(
          state, tournament, { memberCount: team.members.length, open: team.open }, rulesOf(tournament),
          tournament.joined, tournament.myInvitations.some((entry) => entry.teamId === team.id),
        );
        const complete = isComplete(team.members.length, tournament.teamSize!);
        // Team names are unique within a tournament.
        const entry = tournament.competitors.find((competitor) => competitor.name === team.name);
        const placement = entry && settled.get(entry.entryId);
        return (
          <section className="team" key={team.id} aria-labelledby={`team-${team.id}`}>
            <div className="team-head">
              <div className="tournament-row-text">
                <h2 id={`team-${team.id}`} className="team-name">{team.name}</h2>
                <p className="tournament-facts">
                  <StatusDot tone={complete ? 'success' : 'warning'}>
                    {teamStatusLabel(team.members.length, tournament.teamSize!)}
                  </StatusDot>
                  <span>{team.open ? 'Offen' : 'Nur mit Einladung'}</span>
                  {placement && <span>{placement}</span>}
                  {entry?.withdrawn && <StatusDot tone="warning">Ausgeschieden</StatusDot>}
                  {problem === 'full' && <span>Das Turnier ist voll.</span>}
                </p>
              </div>
              {problem === null && (
                <Button size="sm" type="button" disabled={saving} aria-label={`${team.name} beitreten`}
                  onClick={() => void send('join-team', { teamId: team.id })}>Beitreten</Button>
              )}
              {leads && (
                <RowMenu name={team.name}>
                  <li>
                    <button type="button" onClick={() => onPick({ mode: 'admit-member', teamId: team.id })}>
                      <PlusIcon />Mitglied aufnehmen
                    </button>
                  </li>
                  {entry && tournament.format !== 'leaderboard' && (
                    <DropOutItems state={state} knockoutStarted={tournament.knockoutStartedAt !== null} competitor={entry} matches={tournament.matches} onConfirm={onConfirm} onReinstate={onReinstate} />
                  )}
                  {!hasStarted(state) && (
                    <li>
                      <button type="button" className="menu-danger" onClick={() => onConfirm(dissolveQuestion(tournament, team))}>
                        <TrashIcon />Team auflösen
                      </button>
                    </li>
                  )}
                </RowMenu>
              )}
            </div>
            <MemberList tournament={tournament} team={team} onConfirm={leads ? onConfirm : undefined} />
          </section>
        );
      })}
    </section>
  );
}
