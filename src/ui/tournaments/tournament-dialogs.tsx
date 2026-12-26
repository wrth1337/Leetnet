'use client';

import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { fullName } from '@/domain/chat-targets';
import { rebaseFields, versionConflictReason, type VersionConflict } from '@/domain/edit-version';
import { initialsOf } from '@/domain/initials';
import { matchesName } from '@/domain/participant-search';
import { parseBerlinLocalTime, toBerlinLocalInput } from '@/domain/schedule';
import { formatTableTime } from '@/domain/time-format';
import { roundKeyLabel } from '@/domain/tournament-knockout';
import { isFull, type TournamentDetail, type TournamentPerson } from '@/domain/tournaments';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { EmptyState } from '@/ui/components/empty-state';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { SearchField } from '@/ui/components/search-field';
import { useKeptInputs, VersionConflictDialog } from '@/ui/components/version-conflict';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';
import { timedRounds } from './timed-rounds';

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
  }, { reload: onChanged });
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

function RoundTimesForm({ tournament, onClose, onChanged }: Callbacks & { tournament: TournamentDetail }) {
  const language = useLanguage();
  const allTexts = useTexts();
  const texts = allTexts.tournamentsView.dialogs;
  const { state, run, reset } = useAction<unknown>(`/tournaments/${tournament.id}/actions`, () => {
    onChanged();
    onClose();
  }, { reload: onChanged });
  const keys = timedRounds(tournament);
  const draftOf = (times: TournamentDetail['roundTimes']) =>
    Object.fromEntries(keys.map((key) => [key, localInput(times[key])])) as Record<string, string>;
  const [values, setValues] = useState(() => draftOf(tournament.roundTimes));
  // What the fields were filled from: the version the server is asked to change.
  const [base, setBase] = useState(() => ({ draft: draftOf(tournament.roundTimes), version: tournament.roundTimesVersion }));
  const [conflict, setConflict] = useState<VersionConflict<TournamentDetail['roundTimes']> | null>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const { keep, keptInputs } = useKeptInputs(() => saveButton.current?.focus());
  const busy = state.kind === 'saving' || state.kind === 'done';
  const labelOf = (key: (typeof keys)[number]) => texts.optionalRound(roundKeyLabel(key, allTexts.tournaments));
  // The server sends the newer times as the fields spell them.
  const newer = (current: TournamentDetail['roundTimes']) =>
    Object.fromEntries(keys.map((key) => [key, current[key] ?? ''])) as Record<string, string>;

  async function save(sent: Record<string, string>, version: number) {
    const form = new FormData();
    for (const [key, value] of Object.entries(sent)) form.set(key, value);
    form.set('intent', 'round-times');
    form.set('version', String(version));
    const { data } = await run(form);
    if (data.reason === versionConflictReason) setConflict(data as unknown as VersionConflict<TournamentDetail['roundTimes']>);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(values, base.version);
  }

  function loadNewer({ version, current }: VersionConflict<TournamentDetail['roundTimes']>) {
    // Only what differs from the newer version is worth keeping.
    keep(keys.filter((key) => values[key] !== newer(current)[key]).map((key) => {
      const time = parseBerlinLocalTime(values[key]);
      return { label: labelOf(key), value: time ? formatTableTime(language, time) : values[key]! };
    }));
    setValues(newer(current));
    setBase({ draft: newer(current), version });
    setConflict(null);
    reset();
    onChanged();
  }

  // Saves on top of the version the dialog showed; a third save in between is asked about again.
  async function overwrite({ version, current }: VersionConflict<TournamentDetail['roundTimes']>) {
    const next = rebaseFields(values, base.draft, newer(current));
    setValues(next);
    setBase({ draft: newer(current), version });
    setConflict(null);
    await save(next, version);
  }

  return (
    <>
      {keptInputs}
      <form className="round-times" onSubmit={submit} noValidate>
        <p>
          {tournament.format === 'knockout' ? texts.firstRound : texts.firstMatchday}{texts.beginsWithTournament}
          {!tournament.startedAt && texts.noRoundsAfterStart}
        </p>
        {keys.map((key) => (
          <FormField key={key} id={`round-time-${key}`} name={key} label={labelOf(key)} type="datetime-local"
            value={values[key]} onChange={(event) => { const { value } = event.target; setValues((current) => ({ ...current, [key]: value })); }}
            aria-invalid={state.kind === 'error' && state.reason === key ? true : undefined} />
        ))}
        {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
        <Actions>
          <Button type="button" disabled={busy} onClick={onClose}>{texts.cancel}</Button>
          <Button ref={saveButton} type="submit" variant="primary" disabled={busy}>{texts.save}</Button>
        </Actions>
      </form>
      {conflict && (
        <VersionConflictDialog changedBy={conflict.changedBy} changedAt={conflict.changedAt}
          onLoad={() => loadNewer(conflict)} onOverwrite={() => void overwrite(conflict)}
          onClose={() => { setConflict(null); reset(); }} />
      )}
    </>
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
  // Completes the accessible name of each button: "invite LKoch".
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
