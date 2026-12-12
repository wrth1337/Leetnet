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
import { useTexts } from '@/ui/i18n/language-provider';

export type DialogParticipant = { id: string; nickname: string; firstName: string; lastName: string };

const participantUrl = (id: string) => `/admin/api/participants/${id}`;

function Credentials({ nickname, password, passwordLabel }: { nickname?: string; password: string; passwordLabel: string }) {
  const texts = useTexts().admin.participantDialogs;
  return (
    <dl className="credentials">
      {nickname && (<><dt>{texts.nickname}</dt><dd><code>{nickname}</code></dd></>)}
      <dt>{passwordLabel}</dt>
      <dd><code>{password}</code> <CopyButton text={password} /></dd>
    </dl>
  );
}

export function CreateParticipantDialog({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  return (
    <Dialog open={open} title={texts.createTitle} onClose={onClose}>
      <CreateBody onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

function CreateBody({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  const { state, run, reset } = useAction<{ nickname: string; password: string }>(
    '/admin/api/participants', onChanged, { unknown: texts.createUnknown });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(new FormData(event.currentTarget));
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.created}</Notice>
        <Credentials nickname={state.data.nickname} password={state.data.password} passwordLabel={texts.defaultPassword} />
        <Actions>
          <Button type="button" onClick={onClose}>{texts.close}</Button>
          <Button type="button" onClick={reset}>{texts.another}</Button>
        </Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'create-participant-error' : undefined}>
      <FormField id="participant-first-name" name="firstName" label={texts.firstName} type="text" maxLength={maximumPersonNameLength} required />
      <FormField id="participant-last-name" name="lastName" label={texts.lastName} type="text" maxLength={maximumPersonNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="create-participant-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
        <Button type="submit" disabled={state.kind === 'saving'}>{state.kind === 'saving' ? texts.creating : texts.submitCreate}</Button>
      </Actions>
    </form>
  );
}

export function EditNamesDialog({ participant, onClose, onChanged }: { participant: DialogParticipant | null; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  return (
    <Dialog open={participant !== null} title={texts.editNamesTitle} onClose={onClose}>
      {participant && <EditNamesBody participant={participant} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function EditNamesBody({ participant, onClose, onChanged }: { participant: DialogParticipant; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  const { state, run } = useAction<unknown>(participantUrl(participant.id), onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', 'names');
    void run(form);
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'edit-names-error' : undefined}>
      <p>{texts.account(participant.nickname)}</p>
      <FormField id="edit-first-name" name="firstName" label={texts.firstName} type="text" defaultValue={participant.firstName} maxLength={maximumPersonNameLength} required />
      <FormField id="edit-last-name" name="lastName" label={texts.lastName} type="text" defaultValue={participant.lastName} maxLength={maximumPersonNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="edit-names-error">{state.message}</Notice>}
      {state.kind === 'done' && <Notice kind="success">{texts.namesSaved}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{state.kind === 'done' ? texts.close : texts.cancel}</Button>
        <Button type="submit" variant="primary" disabled={state.kind === 'saving'}>{texts.save}</Button>
      </Actions>
    </form>
  );
}

export type SeatParticipant = DialogParticipant & { seat: string | null };

export function EditSeatDialog({ participant, onClose, onChanged }: { participant: SeatParticipant | null; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  return (
    <Dialog open={participant !== null} title={texts.editSeatTitle} onClose={onClose}>
      {participant && <EditSeatBody participant={participant} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function EditSeatBody({ participant, onClose, onChanged }: { participant: SeatParticipant; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  const { state, run } = useAction<unknown>(participantUrl(participant.id), onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', 'seat');
    void run(form);
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'edit-seat-error' : undefined}>
      <p>{texts.account(participant.nickname)}</p>
      <FormField id="edit-seat" name="seat" label={texts.seat} type="text" defaultValue={participant.seat ?? ''}
        maxLength={maximumSeatLength} autoComplete="off" help={texts.seatHelp} />
      {state.kind === 'error' && <Notice kind="error" id="edit-seat-error">{state.message}</Notice>}
      {state.kind === 'done' && <Notice kind="success">{texts.seatSaved}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{state.kind === 'done' ? texts.close : texts.cancel}</Button>
        <Button type="submit" variant="primary" disabled={state.kind === 'saving'}>{texts.save}</Button>
      </Actions>
    </form>
  );
}

export function ResetPasswordDialog({ participant, onClose, onChanged }: { participant: DialogParticipant | null; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  return (
    <Dialog open={participant !== null} title={texts.resetTitle} onClose={onClose}>
      {participant && <ResetPasswordBody participant={participant} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function ResetPasswordBody({ participant, onClose, onChanged }: { participant: DialogParticipant; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  const { state, run } = useAction<{ password: string }>(
    participantUrl(participant.id), onChanged, { unknown: texts.resetUnknown });
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.passwordReset(participant.nickname)}</Notice>
        <Credentials password={state.data.password} passwordLabel={texts.newPassword} />
        <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{texts.resetQuestion(participant.nickname)}</p>
      {state.kind === 'error' && <Notice kind="error" id="reset-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
        <Button type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('password'))}>{texts.generate}</Button>
      </Actions>
    </>
  );
}

export type StatusChange = { participant: DialogParticipant; kind: 'disable' | 'enable' };

export function StatusDialog({ change, onClose, onChanged }: { change: StatusChange | null; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  return (
    <Dialog open={change !== null} title={change?.kind === 'enable' ? texts.enableTitle : texts.disableTitle} size="sm" onClose={onClose}>
      {change && <StatusBody change={change} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function StatusBody({ change, onClose, onChanged }: { change: StatusChange; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  const { state, run } = useAction<unknown>(participantUrl(change.participant.id), onChanged);
  const enabling = change.kind === 'enable';
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{enabling ? texts.enabled : texts.disabled}</Notice>
        <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{enabling ? texts.enableQuestion(change.participant.nickname) : texts.disableQuestion(change.participant.nickname)}</p>
      {state.kind === 'error' && <Notice kind="error" id="status-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
        <Button type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm(change.kind))}>
          {enabling ? texts.enable : texts.disable}
        </Button>
      </Actions>
    </>
  );
}

export function DeleteDialog({ participant, onClose, onChanged }: { participant: DialogParticipant | null; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  return (
    <Dialog open={participant !== null} title={texts.deleteTitle} size="sm" onClose={onClose}>
      {participant && <DeleteBody participant={participant} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ participant, onClose, onChanged }: { participant: DialogParticipant; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().admin.participantDialogs;
  const [disabledInstead, setDisabledInstead] = useState(false);
  const { state, run } = useAction<unknown>(participantUrl(participant.id), onChanged);
  const disable = useAction<unknown>(
    participantUrl(participant.id), () => { setDisabledInstead(true); onChanged(); }, { reload: onChanged });
  if (state.kind === 'done' || disabledInstead) {
    return (
      <>
        <Notice kind="success">{disabledInstead ? texts.disabledInstead : texts.deleted}</Notice>
        <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
      </>
    );
  }
  const hasContent = state.kind === 'error' && state.reason === 'has-content';
  const error = disable.state.kind === 'error' ? disable.state.message : state.kind === 'error' ? state.message : null;
  return (
    <>
      <p>{texts.deleteQuestion(participant.nickname, `${participant.firstName} ${participant.lastName}`)}</p>
      {error && <Notice kind="error" id="delete-error">{error}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
        {hasContent
          ? <Button type="button" disabled={disable.state.kind === 'saving'} onClick={() => void disable.run(intentForm('disable'))}>{texts.disableInstead}</Button>
          : <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>{texts.confirmDelete}</Button>}
      </Actions>
    </>
  );
}
