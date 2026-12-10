'use client';

// What "Dein Team" and the tab "Teams" share: the members of a team and the questions before changing it.
import { useState } from 'react';
import { fullName } from '@/domain/chat-targets';
import { initialsOf } from '@/domain/initials';
import { losesPlace, isComplete, teamLineup } from '@/domain/tournament-teams';
import type { TournamentDetail, TournamentTeam } from '@/domain/tournaments';
import { Avatar } from '@/ui/components/avatar';
import { Badge } from '@/ui/components/badge';
import { PersonLink } from '@/ui/components/person-link';
import { postForm } from '@/ui/components/post-form';
import { RowMenu } from '@/ui/components/row-menu';
import { StatusDot } from '@/ui/components/status-dot';
import { intentForm } from '@/ui/components/dialog-action';
import { CheckIcon, TrashIcon } from '@/ui/icons';
import type { Confirmation } from './tournament-dialogs';

type Member = TournamentTeam['members'][number];

// An action that takes effect at once; the reason of a rejection is shown next to where it was started.
export function useTeamAction(tournamentId: string, onChanged: () => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(intent: string, fields: Record<string, string>) {
    setSaving(true);
    setError(null);
    const form = intentForm(intent);
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    const result = await postForm(`/tournaments/${tournamentId}/actions`, form);
    setSaving(false);
    if (!result.ok) setError(result.data.error ?? 'Die Änderung konnte nicht gespeichert werden.');
    onChanged();
  }
  return { saving, error, send };
}

const costOfLosingOne = (tournament: TournamentDetail, team: TournamentTeam) =>
  losesPlace(team.members.length, tournament.teamSize!)
    ? ' Dem Team fehlt dann ein Spieler, und es verliert seine Stelle im Turnier.' : '';

export const leaveQuestion = (tournament: TournamentDetail, team: TournamentTeam): Confirmation => ({
  intent: 'leave-team', fields: { teamId: team.id }, title: 'Team verlassen', confirmLabel: 'Verlassen', danger: true,
  question: <>Team <strong>{team.name}</strong> verlassen?{costOfLosingOne(tournament, team)}</>,
});

// Team names are unique within a tournament.
const hasAttempts = (tournament: TournamentDetail, team: TournamentTeam) => {
  const entry = tournament.competitors.find((competitor) => competitor.name === team.name);
  return tournament.attempts.some((attempt) => attempt.entryId === entry?.entryId);
};

export const dissolveQuestion = (tournament: TournamentDetail, team: TournamentTeam): Confirmation => ({
  intent: 'dissolve-team', fields: { teamId: team.id }, title: 'Team auflösen', confirmLabel: 'Endgültig auflösen', danger: true,
  question: (
    <>
      Team <strong>{team.name}</strong> mit allen Mitgliedern und Einladungen auflösen?
      {isComplete(team.members.length, tournament.teamSize!) && ' Es verliert seine Stelle im Turnier.'}
      {hasAttempts(tournament, team) && ' Alle Versuche des Teams werden gelöscht.'}
    </>
  ),
});

// The members, players first. `onConfirm` offers the actions of the captain and the leader on each of the others.
export function MemberList({ tournament, team, onConfirm, keepsMembers = false }: {
  tournament: TournamentDetail;
  team: TournamentTeam;
  onConfirm?: (confirmation: Confirmation) => void;
  // Members cannot be removed right now.
  keepsMembers?: boolean;
}) {
  const { substitutes } = teamLineup(team.members, tournament.teamSize!);
  const remove = (member: Member): Confirmation => ({
    intent: 'remove-member', fields: { teamId: team.id, accountId: member.accountId },
    title: 'Mitglied entfernen', confirmLabel: 'Entfernen', danger: true,
    question: <><strong>{member.nickname}</strong> aus <strong>{team.name}</strong> entfernen?{costOfLosingOne(tournament, team)}</>,
  });
  const promote = (member: Member): Confirmation => ({
    intent: 'transfer-captain', fields: { teamId: team.id, accountId: member.accountId },
    title: 'Kapitän übergeben', confirmLabel: 'Übergeben',
    question: <><strong>{member.nickname}</strong> zum Kapitän von <strong>{team.name}</strong> machen?</>,
  });
  return (
    <ul className="tournament-list" aria-label={`Mitglieder von ${team.name}`}>
      {team.members.map((member) => (
        <li className="tournament-row" key={member.accountId}>
          <PersonLink id={member.accountId} avatarOnly>
            <Avatar id={member.accountId}>{initialsOf(member.firstName, member.lastName, member.nickname)}</Avatar>
          </PersonLink>
          <div className="tournament-row-text">
            <p><PersonLink id={member.accountId}>{member.nickname}</PersonLink></p>
            <p>{fullName(member)}{member.seat !== null && ` · Platz ${member.seat}`}</p>
          </div>
          {member.accountId === team.captainId && <Badge>Kapitän</Badge>}
          {substitutes.includes(member) && <Badge>Ersatz</Badge>}
          {member.disabled && <StatusDot>Deaktiviert</StatusDot>}
          {onConfirm && member.accountId !== team.captainId && (
            <RowMenu name={member.nickname}>
              <li><button type="button" onClick={() => onConfirm(promote(member))}><CheckIcon />Zum Kapitän machen</button></li>
              {!keepsMembers && (
                <li>
                  <button type="button" className="menu-danger" onClick={() => onConfirm(remove(member))}><TrashIcon />Entfernen</button>
                </li>
              )}
            </RowMenu>
          )}
        </li>
      ))}
    </ul>
  );
}
