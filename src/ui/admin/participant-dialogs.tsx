'use client';

import { useState, type FormEvent } from 'react';
import { maximumPersonNameLength } from '@/domain/participant-name';
import { maximumSeatLength } from '@/domain/seat';
import { Dialog } from '@/ui/components/dialog';
import { CopyButton } from '@/ui/components/copy-button';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';

export type DialogParticipant = { id: string; nickname: string; firstName: string; lastName: string };

const participantUrl = (id: string) => `/admin/api/participants/${id}`;

function Credentials({ nickname, password, passwordLabel }: { nickname?: string; password: string; passwordLabel: string }) {
  return (
    <dl className="credentials">
      {nickname && (<><dt>Nickname</dt><dd><code>{nickname}</code></dd></>)}
      <dt>{passwordLabel}</dt>
      <dd><code>{password}</code> <CopyButton text={password} /></dd>
    </dl>
  );
}

export function CreateParticipantDialog({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  return (
    <Dialog open={open} title="Teilnehmer anlegen" onClose={onClose}>
      <CreateBody onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

function CreateBody({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const { state, run, reset } = useAction<{ nickname: string; password: string }>('/admin/api/participants', onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(new FormData(event.currentTarget));
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Das Konto wurde angelegt. Gib diese Zugangsdaten weiter; das Passwort wird nur jetzt angezeigt.</Notice>
        <Credentials nickname={state.data.nickname} password={state.data.password} passwordLabel="Standardpasswort" />
        <Actions>
          <Button type="button" onClick={onClose}>Schließen</Button>
          <Button type="button" onClick={reset}>Weiteren anlegen</Button>
        </Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'create-participant-error' : undefined}>
      <FormField id="participant-first-name" name="firstName" label="Vorname" type="text" maxLength={maximumPersonNameLength} required />
      <FormField id="participant-last-name" name="lastName" label="Nachname" type="text" maxLength={maximumPersonNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="create-participant-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button type="submit" disabled={state.kind === 'saving'}>{state.kind === 'saving' ? 'Wird angelegt…' : 'Anlegen'}</Button>
      </Actions>
    </form>
  );
}

export function EditNamesDialog({ participant, onClose, onChanged }: { participant: DialogParticipant | null; onClose: () => void; onChanged: () => void }) {
  return (
    <Dialog open={participant !== null} title="Namen bearbeiten" onClose={onClose}>
      {participant && <EditNamesBody participant={participant} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function EditNamesBody({ participant, onClose, onChanged }: { participant: DialogParticipant; onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<unknown>(participantUrl(participant.id), onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', 'names');
    void run(form);
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'edit-names-error' : undefined}>
      <p>Konto <code>{participant.nickname}</code></p>
      <FormField id="edit-first-name" name="firstName" label="Vorname" type="text" defaultValue={participant.firstName} maxLength={maximumPersonNameLength} required />
      <FormField id="edit-last-name" name="lastName" label="Nachname" type="text" defaultValue={participant.lastName} maxLength={maximumPersonNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="edit-names-error">{state.message}</Notice>}
      {state.kind === 'done' && <Notice kind="success">Die Namen wurden gespeichert.</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{state.kind === 'done' ? 'Schließen' : 'Abbrechen'}</Button>
        <Button type="submit" variant="primary" disabled={state.kind === 'saving'}>Speichern</Button>
      </Actions>
    </form>
  );
}

export type SeatParticipant = DialogParticipant & { seat: string | null };

export function EditSeatDialog({ participant, onClose, onChanged }: { participant: SeatParticipant | null; onClose: () => void; onChanged: () => void }) {
  return (
    <Dialog open={participant !== null} title="Platz bearbeiten" onClose={onClose}>
      {participant && <EditSeatBody participant={participant} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function EditSeatBody({ participant, onClose, onChanged }: { participant: SeatParticipant; onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<unknown>(participantUrl(participant.id), onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', 'seat');
    void run(form);
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'edit-seat-error' : undefined}>
      <p>Konto <code>{participant.nickname}</code></p>
      <FormField id="edit-seat" name="seat" label="Platz (optional)" type="text" defaultValue={participant.seat ?? ''}
        maxLength={maximumSeatLength} autoComplete="off" help="Etwa „B12“. Leer lassen, um den Platz zu entfernen." />
      {state.kind === 'error' && <Notice kind="error" id="edit-seat-error">{state.message}</Notice>}
      {state.kind === 'done' && <Notice kind="success">Der Platz wurde gespeichert.</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{state.kind === 'done' ? 'Schließen' : 'Abbrechen'}</Button>
        <Button type="submit" variant="primary" disabled={state.kind === 'saving'}>Speichern</Button>
      </Actions>
    </form>
  );
}

export function ResetPasswordDialog({ participant, onClose, onChanged }: { participant: DialogParticipant | null; onClose: () => void; onChanged: () => void }) {
  return (
    <Dialog open={participant !== null} title="Passwort neu setzen" onClose={onClose}>
      {participant && <ResetPasswordBody participant={participant} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function ResetPasswordBody({ participant, onClose, onChanged }: { participant: DialogParticipant; onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<{ password: string }>(participantUrl(participant.id), onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Das neue Passwort für <code>{participant.nickname}</code> gilt ab sofort; bestehende Sitzungen wurden beendet. Es wird nur jetzt angezeigt.</Notice>
        <Credentials password={state.data.password} passwordLabel="Neues Passwort" />
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>Für <code>{participant.nickname}</code> wird ein neues Passwort erzeugt. Das alte Passwort und bestehende Sitzungen enden sofort.</p>
      {state.kind === 'error' && <Notice kind="error" id="reset-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('password'))}>Neues Passwort erzeugen</Button>
      </Actions>
    </>
  );
}

export type StatusChange = { participant: DialogParticipant; kind: 'disable' | 'enable' };

export function StatusDialog({ change, onClose, onChanged }: { change: StatusChange | null; onClose: () => void; onChanged: () => void }) {
  return (
    <Dialog open={change !== null} title={change?.kind === 'enable' ? 'Konto reaktivieren' : 'Konto deaktivieren'} size="sm" onClose={onClose}>
      {change && <StatusBody change={change} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function StatusBody({ change, onClose, onChanged }: { change: StatusChange; onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<unknown>(participantUrl(change.participant.id), onChanged);
  const enabling = change.kind === 'enable';
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{enabling ? 'Das Konto ist wieder aktiv und kann sich anmelden.' : 'Das Konto wurde deaktiviert; bestehende Sitzungen sind beendet.'}</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{enabling
        ? <>Konto <code>{change.participant.nickname}</code> reaktivieren? Es kann sich danach wieder anmelden.</>
        : <>Konto <code>{change.participant.nickname}</code> deaktivieren? Es kann sich nicht mehr anmelden, Seiten, Ankündigungen, Kommentare und Gruppen bleiben erhalten.</>}</p>
      {state.kind === 'error' && <Notice kind="error" id="status-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm(change.kind))}>
          {enabling ? 'Reaktivieren' : 'Deaktivieren'}
        </Button>
      </Actions>
    </>
  );
}

export function DeleteDialog({ participant, onClose, onChanged }: { participant: DialogParticipant | null; onClose: () => void; onChanged: () => void }) {
  return (
    <Dialog open={participant !== null} title="Konto löschen" size="sm" onClose={onClose}>
      {participant && <DeleteBody participant={participant} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ participant, onClose, onChanged }: { participant: DialogParticipant; onClose: () => void; onChanged: () => void }) {
  const [disabledInstead, setDisabledInstead] = useState(false);
  const { state, run } = useAction<unknown>(participantUrl(participant.id), onChanged);
  const disable = useAction<unknown>(participantUrl(participant.id), () => { setDisabledInstead(true); onChanged(); });
  if (state.kind === 'done' || disabledInstead) {
    return (
      <>
        <Notice kind="success">{disabledInstead ? 'Das Konto wurde stattdessen deaktiviert.' : 'Das Konto wurde gelöscht.'}</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  const hasContent = state.kind === 'error' && state.reason === 'has-content';
  const error = disable.state.kind === 'error' ? disable.state.message : state.kind === 'error' ? state.message : null;
  return (
    <>
      <p>Konto <code>{participant.nickname}</code> ({participant.firstName} {participant.lastName}) endgültig löschen? Das lässt sich nicht rückgängig machen. Mitgliedschaften und Sitzungen werden entfernt.</p>
      {error && <Notice kind="error" id="delete-error">{error}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        {hasContent
          ? <Button type="button" disabled={disable.state.kind === 'saving'} onClick={() => void disable.run(intentForm('disable'))}>Stattdessen deaktivieren</Button>
          : <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>Endgültig löschen</Button>}
      </Actions>
    </>
  );
}
