'use client';

import { useEffect } from 'react';
import { captainActionProblem, foundProblem, teamStatusLabel, isComplete } from '@/domain/tournament-teams';
import type { TournamentDetail, TournamentState, TournamentTeam } from '@/domain/tournaments';
import { AppLink } from '@/ui/components/app-link';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Notice } from '@/ui/components/notice';
import { PersonLink } from '@/ui/components/person-link';
import { StatusDot } from '@/ui/components/status-dot';
import { Switch } from '@/ui/components/switch';
import { PlusIcon } from '@/ui/icons';
import { postRead } from '@/ui/notifications/use-notifications';
import type { TeamPicker } from './team-dialogs';
import { freeSlots } from './team-rules';
import { dissolveQuestion, leaveQuestion, MemberList, useTeamAction } from './team-parts';
import { startTime } from './start-time';
import type { Confirmation } from './tournament-dialogs';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

type Props = {
  tournament: TournamentDetail;
  viewerId: string;
  state: TournamentState;
  now: number;
  onChanged: () => void;
  onFound: () => void;
  onPick: (picker: TeamPicker) => void;
  onConfirm: (confirmation: Confirmation) => void;
};

// "Dein Team": the own team with what its member or captain can do, or how to get into one.
export function TeamCard(props: Props) {
  const { tournament, viewerId } = props;
  const texts = useTexts().tournamentsTeams.card;
  const team = tournament.teams.find((entry) => entry.members.some((member) => member.accountId === viewerId));

  // Seeing the invitations here reads them, as opening an announcement does.
  const unread = tournament.myInvitations.filter((entry) => entry.unread).map((entry) => entry.teamId).join(',');
  useEffect(() => {
    if (unread) void postRead(unread.split(',').map((teamId) => ({ kind: 'invitation' as const, teamId })));
  }, [unread]);

  return (
    <Card title={texts.title} titleId="tournament-team">
      {team ? <OwnTeam {...props} team={team} /> : <NoTeam {...props} />}
    </Card>
  );
}

function NoTeam({ tournament, state, now, onChanged, onFound }: Props) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.tournamentsTeams.card;
  const { saving, error, send } = useTeamAction(tournament.id, onChanged);
  const problem = foundProblem(state, false);
  const deadline = tournament.format === 'leaderboard' ? null : startTime(language, tournament.registrationClosesAt, now);
  if (problem && problem !== 'already') return <p>{allTexts.tournamentsView.reasons[problem]}</p>;
  const invitations = tournament.myInvitations;
  return (
    <>
      <p>
        {texts.noTeamBefore}
        <AppLink href={`/tournaments/${tournament.id}/participants`}>{texts.noTeamLink}</AppLink>{texts.noTeamAfter}
      </p>
      <p className="card-hint">{deadline ? texts.until(deadline) : texts.untilClosed}</p>
      {invitations.length > 0 && (
        <ul className="tournament-list" aria-label={texts.invitations}>
          {invitations.map((invitation, index) => (
            <li className="tournament-row team-invitation" key={invitation.teamId}>
              <div className="tournament-row-text">
                <p>
                  <PersonLink id={invitation.inviterId}>{invitation.inviter}</PersonLink>{texts.invites.before}
                  <strong>{invitation.teamName}</strong>{texts.invites.after}
                </p>
              </div>
              <Button size="sm" type="button" variant={index === 0 ? 'primary' : undefined} disabled={saving}
                aria-label={texts.acceptAria(invitation.teamName)}
                onClick={() => void send('accept', { teamId: invitation.teamId })}>{texts.accept}</Button>
              <Button size="sm" type="button" variant="ghost" disabled={saving}
                aria-label={texts.declineAria(invitation.teamName)}
                onClick={() => void send('decline', { teamId: invitation.teamId })}>{texts.decline}</Button>
            </li>
          ))}
        </ul>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      <div className="tournament-registration-action">
        {/* One primary action: an invitation comes before founding a team of one's own. */}
        <Button variant={invitations.length === 0 ? 'primary' : undefined} type="button" onClick={onFound}>{texts.found}</Button>
      </div>
    </>
  );
}

function OwnTeam({ tournament, viewerId, state, now, onChanged, onPick, onConfirm, team }: Props & { team: TournamentTeam }) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.tournamentsTeams.card;
  const { saving, error, send } = useTeamAction(tournament.id, onChanged);
  const captain = team.captainId === viewerId;
  const open = state === 'open';
  const runsTeam = captainActionProblem(state, captain) === null;
  const complete = isComplete(team.members.length, tournament.teamSize!);
  // From the first attempt on only a leader takes members out of a team or dissolves it.
  const own = tournament.competitors.find((competitor) => competitor.mine);
  const attempted = tournament.attempts.some((attempt) => attempt.entryId === own?.entryId);
  const deadline = tournament.format === 'leaderboard' ? null : startTime(language, tournament.registrationClosesAt, now);
  return (
    <>
      <h3 className="team-name">{team.name}</h3>
      <p><StatusDot tone={complete ? 'success' : 'warning'}>{teamStatusLabel(team.members.length, tournament.teamSize!, allTexts.tournaments)}</StatusDot></p>
      <MemberList tournament={tournament} team={team} onConfirm={runsTeam ? onConfirm : undefined} keepsMembers={attempted} />
      {runsTeam && team.invited.length > 0 && (
        <>
          <h3 className="team-subheading">{texts.invited}</h3>
          <ul className="tournament-list" aria-label={texts.openInvitations}>
            {team.invited.map((person) => (
              <li className="tournament-row" key={person.accountId}>
                <div className="tournament-row-text">
                  <p><PersonLink id={person.accountId}>{person.nickname}</PersonLink></p>
                </div>
                <Button size="sm" type="button" variant="ghost" disabled={saving}
                  aria-label={texts.withdrawAria(person.nickname)}
                  onClick={() => void send('withdraw-invitation', { teamId: team.id, accountId: person.accountId })}>
                  {texts.withdraw}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {runsTeam && (
        <div className="team-setting">
          <Switch label={texts.everyoneCanJoin} checked={team.open} disabled={saving}
            onChange={(next) => void send('team-open', { teamId: team.id, open: String(next) })} />
        </div>
      )}
      {open
        ? (
          <p className="card-hint">
            {attempted ? texts.afterAttempt
              : deadline ? texts.changesUntil(deadline) : texts.leaveUntilAttempt}
          </p>
        )
        : <p className="card-hint">{allTexts.tournamentsView.reasons[state === 'cancelled' ? 'cancelled' : 'closed']} {texts.leadersOnly}</p>}
      {runsTeam && !attempted && team.members.length > 1 && (
        <p className="card-hint">{texts.handOverFirst}</p>
      )}
      {runsTeam && freeSlots(tournament, team) === 0 && (
        <p className="card-hint" id="team-no-slot">{texts.noSlot}</p>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {open && (
        <div className="tournament-registration-action team-actions">
          {captain ? (
            <>
              <Button variant="primary" type="button" disabled={freeSlots(tournament, team) === 0}
                aria-describedby={freeSlots(tournament, team) === 0 ? 'team-no-slot' : undefined}
                onClick={() => onPick({ mode: 'invite', teamId: team.id })}><PlusIcon />{texts.invite}</Button>
              {!attempted && (
                <Button type="button" onClick={() => onConfirm(dissolveQuestion(tournament, team, allTexts.tournamentsTeams.parts))}>{texts.dissolve}</Button>
              )}
            </>
          ) : !attempted && (
            <Button type="button" onClick={() => onConfirm(leaveQuestion(tournament, team, allTexts.tournamentsTeams.parts))}>{texts.leave}</Button>
          )}
        </div>
      )}
    </>
  );
}
