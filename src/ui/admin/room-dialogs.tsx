'use client';

import { useState, type FormEvent } from 'react';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';
import { roomAccessLevels, type RoomAccess } from '@/domain/room-grants';
import { maximumRoomNameLength } from '@/domain/room-name';
import { plural } from '@/domain/i18n/plural';
import { Dialog, useDialogBusy } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { postForm } from '@/ui/components/post-form';
import type { Room, RoomGroup } from './rooms-view';

type RoomDialogProps = { room: Room | null; onClose: () => void; onChanged: () => void };

const roomUrl = (id: string) => `/admin/api/rooms/${id}`;

export function CreateRoomDialog({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().adminContent.rooms;
  return (
    <Dialog open={open} title={texts.createTitle} onClose={onClose}>
      <CreateBody onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

function CreateBody({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().adminContent.rooms;
  const common = useTexts().common;
  const { state, run } = useAction<{ id: string }>('/admin/api/rooms', onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(new FormData(event.currentTarget));
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.created}</Notice>
        <Actions><Button type="button" onClick={onClose}>{common.close}</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'create-room-error' : undefined}>
      <FormField id="create-room-name" name="name" label={texts.nameLabel} type="text" maxLength={maximumRoomNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="create-room-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{common.cancel}</Button>
        <Button type="submit" disabled={state.kind === 'saving'}>{state.kind === 'saving' ? texts.creating : texts.createSubmit}</Button>
      </Actions>
    </form>
  );
}

export function RenameRoomDialog({ room, onClose, onChanged }: RoomDialogProps) {
  const texts = useTexts().adminContent.rooms;
  return (
    <Dialog open={room !== null} title={texts.renameTitle} onClose={onClose}>
      {room && <RenameBody room={room} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function RenameBody({ room, onClose, onChanged }: { room: Room; onClose: () => void; onChanged: () => void }) {
  const texts = useTexts().adminContent.rooms;
  const common = useTexts().common;
  const { state, run } = useAction<unknown>(roomUrl(room.id), onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', 'rename');
    void run(form);
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.renamed}</Notice>
        <Actions><Button type="button" onClick={onClose}>{common.close}</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'rename-room-error' : undefined}>
      <FormField id="rename-room-name" name="name" label={texts.newName} type="text" defaultValue={room.name}
        maxLength={maximumRoomNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="rename-room-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{common.cancel}</Button>
        <Button type="submit" disabled={state.kind === 'saving'}>{texts.save}</Button>
      </Actions>
    </form>
  );
}

export function RoomGrantsDialog({ room, groups, onClose, onChanged }: RoomDialogProps & { groups: readonly RoomGroup[] }) {
  const texts = useTexts().adminContent.rooms;
  return (
    <Dialog open={room !== null} title={texts.grantsTitle} onClose={onClose}>
      {room && <GrantsBody room={room} groups={groups} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

// Every choice is saved right away; the dialog shows the outcome.
function GrantsBody({ room, groups, onClose, onChanged }: {
  room: Room; groups: readonly RoomGroup[]; onClose: () => void; onChanged: () => void;
}) {
  const language = useLanguage();
  const texts = useTexts().adminContent.rooms;
  const common = useTexts().common;
  const [chosen, setChosen] = useState<Record<string, RoomAccess>>(() =>
    Object.fromEntries(room.grants.map((grant) => [grant.groupId, grant.access])));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  useDialogBusy(saving);

  async function change(group: RoomGroup, access: RoomAccess) {
    const before = chosen[group.id] ?? 'none';
    setChosen((current) => ({ ...current, [group.id]: access }));
    setSaving(true);
    setMessage(null);
    const form = intentForm('grant');
    form.set('groupId', group.id);
    form.set('access', access);
    const { ok, data } = await postForm(roomUrl(room.id), form);
    setSaving(false);
    if (ok) {
      setMessage({ kind: 'success', text: texts.grantSaved(group.name) });
      onChanged();
    } else {
      setChosen((current) => ({ ...current, [group.id]: before }));
      setMessage({ kind: 'error', text: data.error ?? texts.grantFailed });
    }
  }

  return (
    <>
      <p>{texts.grantsIntro(room.name)}</p>
      {groups.map((group) => (
        <div className="form-field" key={group.id}>
          <label htmlFor={`room-grant-${group.id}`}>{group.name}</label>
          <select className="form-input" id={`room-grant-${group.id}`} disabled={saving} value={chosen[group.id] ?? 'none'}
            onChange={(event) => void change(group, event.target.value as RoomAccess)}>
            {roomAccessLevels(language).map((level) => <option key={level.key} value={level.key}>{level.label}</option>)}
          </select>
        </div>
      ))}
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <Actions><Button type="button" disabled={saving} onClick={onClose}>{common.close}</Button></Actions>
    </>
  );
}

export function DeleteRoomDialog({ room, onClose, onChanged }: RoomDialogProps) {
  const texts = useTexts().adminContent.rooms;
  return (
    <Dialog open={room !== null} title={texts.deleteTitle} size="sm" onClose={onClose}>
      {room && <DeleteBody room={room} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ room, onClose, onChanged }: { room: Room; onClose: () => void; onChanged: () => void }) {
  const language = useLanguage();
  const texts = useTexts().adminContent.rooms;
  const common = useTexts().common;
  const messagesText = (count: number) => plural(language, count, { one: texts.messages.one, other: texts.messages.other(count) });
  const { state, run } = useAction<{ removedMessages: number }>(roomUrl(room.id), onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.deleted(messagesText(state.data.removedMessages))}</Notice>
        <Actions><Button type="button" onClick={onClose}>{common.close}</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{texts.deleteQuestion(room.name, messagesText(room.messageCount))}</p>
      {state.kind === 'error' && <Notice kind="error" id="delete-room-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{common.cancel}</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>{texts.deleteConfirm}</Button>
      </Actions>
    </>
  );
}
