'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { fullName } from '@/domain/chat-targets';
import { initialsOf } from '@/domain/initials';
import { matchesName } from '@/domain/participant-search';
import { toBerlinLocalInput } from '@/domain/schedule';
import { roundKeyLabel } from '@/domain/tournament-knockout';
import { timedRoundKeys } from '@/domain/tournament-groups';
import { isFull, type TournamentDetail, type TournamentPerson } from '@/domain/tournaments';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { EmptyState } from '@/ui/components/empty-state';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { SearchField } from '@/ui/components/search-field';
import { useTexts } from '@/ui/i18n/language-provider';

export type Confirmation = {
  intent: 'close' | 'start' | 'cancel' | 'delete' | 'remove' | 'leave-team' | 'remove-member' | 'transfer-captain' | 'dissolve-team'
    | 'drop-out' | 'start-knockout' | 'close-leaderboard' | 'reopen-leaderboard' | 'reject-attempt';
  fields?: Record<string, string>;
  title: string;
  question: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  // Runs after success instead of closing the dialog only.
  done?: () => void;
};

export type Callbacks = { onClose: () => void; onChanged: () => void };

export function ConfirmDialog({ id, confirmation, onClose, onChanged }: Callbacks & { id: string; confirmation: Confirmation | null }) {
  return (
    <Dialog open={confirmation !== null} title={confirmation?.title ?? ''} size="sm" onClose={onClose}>
      {confirmation && <ConfirmBody id={id} confirmation={confirmation} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function ConfirmBody({ id, confirmation, onClose, onChanged }: Callbacks & { id: string; confirmation: Confirmation }) {
  const texts = useTexts().tournamentsView.dialogs;
  // After deleting there is nothing left to load again.
  const { state, run } = useAction<unknown>(`/tournaments/${id}/actions`, () => {
    if (confirmation.done) confirmation.done();
    else {
      onChanged();
      onClose();
    }
  });
  function submit() {
    const form = intentForm(confirmation.intent);
    for (const [name, value] of Object.entries(confirmation.fields ?? {})) form.set(name, value);
    void run(form);
  }
  const busy = state.kind === 'saving' || state.kind === 'done';
  return (
    <>
      <p>{confirmation.question}</p>
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={busy} onClick={onClose}>{texts.cancel}</Button>
        <Button variant={confirmation.danger ? 'danger' : 'primary'} type="button" disabled={busy} onClick={submit}>
          {confirmation.confirmLabel}
        </Button>
      </Actions>
    </>
  );
}

const localInput = (time: string | undefined) => (time ? toBerlinLocalInput(new Date(time)) : '');

// The start times of the rounds after the first; an empty field means no time.
export function RoundTimesDialog({ open, tournament, onClose, onChanged }: Callbacks & { open: boolean; tournament: TournamentDetail }) {
  const texts = useTexts().tournamentsView.dialogs;
  return (
    <Dialog open={open} title={texts.roundTimes} onClose={onClose}>
      {open && <RoundTimesForm tournament={tournament} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

// The rounds that can have a time: before the start those the maximum allows.
export const timedRounds = (tournament: TournamentDetail) => timedRoundKeys(
  tournament, tournament.startedAt ? tournament.entryCount : tournament.maxParticipants ?? 0,
);

function RoundTimesForm({ tournament, onClose, onChanged }: Callbacks & { tournament: TournamentDetail }) {
  const allTexts = useTexts();
  const texts = allTexts.tournamentsView.dialogs;
  const { state, run } = useAction<unknown>(`/tournaments/${tournament.id}/actions`, () => {
    onChanged();
    onClose();
  });
  const busy = state.kind === 'saving' || state.kind === 'done';
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', 'round-times');
    void run(form);
  }
  return (
    <form className="round-times" onSubmit={submit} noValidate>
      <p>
        {tournament.format === 'knockout' ? texts.firstRound : texts.firstMatchday}{texts.beginsWithTournament}
        {!tournament.startedAt && texts.noRoundsAfterStart}
      </p>
      {timedRounds(tournament).map((key) => (
        <FormField key={key} id={`round-time-${key}`} name={key} label={texts.optionalRound(roundKeyLabel(key, allTexts.tournaments))} type="datetime-local"
          defaultValue={localInput(tournament.roundTimes[key])}
          aria-invalid={state.kind === 'error' && state.reason === key ? true : undefined} />
      ))}
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={busy} onClick={onClose}>{texts.cancel}</Button>
        <Button type="submit" variant="primary" disabled={busy}>{texts.save}</Button>
      </Actions>
    </form>
  );
}

// The leader adds accounts one after another; the dialog stays open.
export function AdmitDialog({ open, tournament, onClose, onChanged }: Callbacks & { open: boolean; tournament: TournamentDetail }) {
  const allTexts = useTexts();
  const texts = allTexts.tournamentsView.dialogs;
  return (
    <Dialog open={open} title={texts.admitTitle} onClose={onClose}>
      <PeoplePicker tournamentId={tournament.id} people={tournament.candidates} intent="admit"
        verb={texts.admitVerb} label={texts.admit} done={texts.admitted}
        blocked={isFull(tournament) ? allTexts.tournamentsView.reasons.full : null} onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

// Searches the given accounts and sends one action per picked person; the dialog stays open.
export function PeoplePicker({ tournamentId, people, intent, fields, verb, label, done, blocked, onClose, onChanged }: Callbacks & {
  tournamentId: string;
  people: readonly TournamentPerson[];
  intent: 'admit' | 'invite' | 'admit-member';
  fields?: Record<string, string>;
  // Completes the accessible name of each button: "LKoch einladen".
  verb: string;
  label: string;
  done: (nickname: string) => string;
  // Why nobody can be picked right now.
  blocked: string | null;
}) {
  const texts = useTexts().tournamentsView.dialogs;
  const { state, run } = useAction<unknown>(`/tournaments/${tournamentId}/actions`, onChanged);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');
  const matches = people.filter((person) => matchesName(person, query));

  function pick(accountId: string, nickname: string) {
    const form = intentForm(intent);
    for (const [name, value] of Object.entries(fields ?? {})) form.set(name, value);
    form.set('accountId', accountId);
    setPicked(nickname);
    void run(form);
  }

  return (
    <>
      <SearchField id="tournament-people-search" label={texts.search} value={query}
        onChange={(event) => setQuery(event.target.value)} />
      {blocked && <Notice kind="info">{blocked}</Notice>}
      {state.kind === 'done' && <Notice kind="success">{done(picked)}</Notice>}
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      {matches.length === 0 ? <EmptyState compact role="status">{texts.noPeople}</EmptyState> : (
        <ul className="tournament-list tournament-candidates">
          {matches.map((person) => (
            <li className="tournament-row" key={person.accountId}>
              <Avatar id={person.accountId}>{initialsOf(person.firstName, person.lastName, person.nickname)}</Avatar>
              <div className="tournament-row-text">
                <p>{person.nickname}</p>
                <p>{fullName(person)}{person.seat !== null && ` · ${texts.seat(person.seat)}`}</p>
              </div>
              <Button size="sm" type="button" disabled={blocked !== null || state.kind === 'saving'}
                aria-label={texts.personAction(person.nickname, verb)}
                onClick={() => pick(person.accountId, person.nickname)}>{label}</Button>
            </li>
          ))}
        </ul>
      )}
      <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
    </>
  );
}
