'use client';

import { useState, type FormEvent } from 'react';
import { freeInvitationSlots, maximumTeamNameLength, teamCapacity, type TeamRules } from '@/domain/tournament-teams';
import type { TournamentDetail, TournamentTeam } from '@/domain/tournaments';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { Switch } from '@/ui/components/switch';
import { useTexts } from '@/ui/i18n/language-provider';
import { PeoplePicker, type Callbacks } from './tournament-dialogs';

export function FoundTeamDialog({ open, tournamentId, onClose, onChanged }: Callbacks & { open: boolean; tournamentId: string }) {
  const texts = useTexts().tournamentsTeams.dialogs;
  return (
    <Dialog open={open} title={texts.foundTitle} size="sm" onClose={onClose}>
      <FoundTeamForm tournamentId={tournamentId} onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

function FoundTeamForm({ tournamentId, onClose, onChanged }: Callbacks & { tournamentId: string }) {
  const allTexts = useTexts();
  const texts = allTexts.tournamentsTeams.dialogs;
  const { state, run } = useAction<unknown>(`/tournaments/${tournamentId}/actions`, () => {
    onChanged();
    onClose();
  });
  const [open, setOpen] = useState(false);
  const busy = state.kind === 'saving' || state.kind === 'done';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = intentForm('found-team');
    form.set('name', String(new FormData(event.currentTarget).get('name') ?? ''));
    form.set('open', String(open));
    void run(form);
  }

  return (
    <form onSubmit={submit} noValidate>
      <FormField id="team-name" name="name" label={texts.name} type="text" maxLength={maximumTeamNameLength} required
        autoComplete="off" />
      <Switch label={allTexts.tournamentsTeams.card.everyoneCanJoin} checked={open} onChange={setOpen} describedBy="team-open-help" />
      <p id="team-open-help" className="form-help">{texts.openHelp}</p>
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={busy} onClick={onClose}>{texts.cancel}</Button>
        <Button type="submit" variant="primary" disabled={busy}>{texts.foundTitle}</Button>
      </Actions>
    </form>
  );
}

// The captain invites accounts; the leader puts them straight into the team.
export type TeamPicker = { mode: 'invite' | 'admit-member'; teamId: string };

export function TeamPeopleDialog({ picker, tournament, onClose, onChanged }: Callbacks & {
  picker: TeamPicker | null;
  tournament: TournamentDetail;
}) {
  const texts = useTexts().tournamentsTeams.dialogs;
  const team = tournament.teams.find((entry) => entry.id === picker?.teamId);
  const invite = picker?.mode === 'invite';
  return (
    <Dialog open={team !== undefined} title={invite ? texts.inviteTitle : texts.admitTitle(team?.name ?? '')}
      onClose={onClose}>
      {team && (
        <PeoplePicker tournamentId={tournament.id} fields={{ teamId: team.id }} onClose={onClose} onChanged={onChanged}
          {...(invite ? {
            intent: 'invite' as const, verb: texts.inviteVerb, label: texts.invite,
            done: texts.invited,
            people: tournament.candidates.filter((person) => !team.invited.some((entry) => entry.accountId === person.accountId)),
            blocked: freeSlots(tournament, team) === 0 ? texts.noSlot : null,
          } : {
            intent: 'admit-member' as const, verb: texts.admitVerb, label: texts.admit,
            done: texts.admitted,
            people: tournament.candidates,
            blocked: team.members.length >= teamCapacity(rulesOf(tournament)) ? texts.teamFull : null,
          })} />
      )}
    </Dialog>
  );
}

// Only used in team tournaments, which always have both numbers.
export const rulesOf = ({ teamSize, substitutes }: TournamentDetail): TeamRules =>
  ({ teamSize: teamSize!, substitutes: substitutes! });

export const freeSlots = (tournament: TournamentDetail, team: TournamentTeam) =>
  freeInvitationSlots(rulesOf(tournament), team.members.length, team.invited.length);
