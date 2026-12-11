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
import { boldValues } from '@/ui/i18n/template';
import { useTexts } from '@/ui/i18n/language-provider';
import type { Texts } from '@/domain/i18n/texts';

type Member = TournamentTeam['members'][number];

// An action that takes effect at once; the reason of a rejection is shown next to where it was started.
export function useTeamAction(tournamentId: string, onChanged: () => void) {
  const failed = useTexts().common.changeFailed;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(intent: string, fields: Record<string, string>) {
    setSaving(true);
    setError(null);
    const form = intentForm(intent);
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    const result = await postForm(`/tournaments/${tournamentId}/actions`, form);
    setSaving(false);
    if (!result.ok) setError(result.data.error ?? failed);
    onChanged();
  }
  return { saving, error, send };
}

type Parts = Texts['tournamentsTeams']['parts'];

const costOfLosingOne = (tournament: TournamentDetail, team: TournamentTeam, texts: Parts) =>
  losesPlace(team.members.length, tournament.teamSize!) ? texts.loseSpot : '';

export const leaveQuestion = (tournament: TournamentDetail, team: TournamentTeam, texts: Parts): Confirmation => ({
  intent: 'leave-team', fields: { teamId: team.id }, title: texts.leaveTitle, confirmLabel: texts.leaveConfirm, danger: true,
  question: <>{texts.leaveQuestion.before}<strong>{team.name}</strong>{texts.leaveQuestion.after}{costOfLosingOne(tournament, team, texts)}</>,
});

// Team names are unique within a tournament.
const hasAttempts = (tournament: TournamentDetail, team: TournamentTeam) => {
  const entry = tournament.competitors.find((competitor) => competitor.name === team.name);
  return tournament.attempts.some((attempt) => attempt.entryId === entry?.entryId);
};

export const dissolveQuestion = (tournament: TournamentDetail, team: TournamentTeam, texts: Parts): Confirmation => ({
  intent: 'dissolve-team', fields: { teamId: team.id }, title: texts.dissolveTitle, confirmLabel: texts.dissolveConfirm, danger: true,
  question: (
    <>
      {texts.dissolveQuestion.before}<strong>{team.name}</strong>{texts.dissolveQuestion.after}
      {isComplete(team.members.length, tournament.teamSize!) && texts.losesSpot}
      {hasAttempts(tournament, team) && texts.deletesAttempts}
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
  const texts = useTexts().tournamentsTeams.parts;
  const { substitutes } = teamLineup(team.members, tournament.teamSize!);
  const remove = (member: Member): Confirmation => ({
    intent: 'remove-member', fields: { teamId: team.id, accountId: member.accountId },
    title: texts.removeTitle, confirmLabel: texts.removeConfirm, danger: true,
    question: <>{boldValues(texts.removeQuestion, member.nickname, team.name)}{costOfLosingOne(tournament, team, texts)}</>,
  });
  const promote = (member: Member): Confirmation => ({
    intent: 'transfer-captain', fields: { teamId: team.id, accountId: member.accountId },
    title: texts.captainTitle, confirmLabel: texts.captainConfirm,
    question: <>{boldValues(texts.captainQuestion, member.nickname, team.name)}</>,
  });
  return (
    <ul className="tournament-list" aria-label={texts.membersOf(team.name)}>
      {team.members.map((member) => (
        <li className="tournament-row" key={member.accountId}>
          <PersonLink id={member.accountId} avatarOnly>
            <Avatar id={member.accountId}>{initialsOf(member.firstName, member.lastName, member.nickname)}</Avatar>
          </PersonLink>
          <div className="tournament-row-text">
            <p><PersonLink id={member.accountId}>{member.nickname}</PersonLink></p>
            <p>{fullName(member)}{member.seat !== null && ` · ${texts.seat(member.seat)}`}</p>
          </div>
          {member.accountId === team.captainId && <Badge>{texts.captain}</Badge>}
          {substitutes.includes(member) && <Badge>{texts.substitute}</Badge>}
          {member.disabled && <StatusDot>{texts.disabled}</StatusDot>}
          {onConfirm && member.accountId !== team.captainId && (
            <RowMenu name={member.nickname}>
              <li><button type="button" onClick={() => onConfirm(promote(member))}><CheckIcon />{texts.makeCaptain}</button></li>
              {!keepsMembers && (
                <li>
                  <button type="button" className="menu-danger" onClick={() => onConfirm(remove(member))}><TrashIcon />{texts.remove}</button>
                </li>
              )}
            </RowMenu>
          )}
        </li>
      ))}
    </ul>
  );
}
