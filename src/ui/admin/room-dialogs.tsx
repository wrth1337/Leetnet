'use client';

import { useState, type FormEvent } from 'react';
import { roomAccessLevels, type RoomAccess } from '@/domain/room-grants';
import { maximumRoomNameLength } from '@/domain/room-name';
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
  return (
    <Dialog open={open} title="Raum anlegen" onClose={onClose}>
      <CreateBody onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

function CreateBody({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<{ id: string }>('/admin/api/rooms', onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(new FormData(event.currentTarget));
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Der Raum wurde angelegt. Bis du Freigaben vergibst, sehen ihn nur Admins.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'create-room-error' : undefined}>
      <FormField id="create-room-name" name="name" label="Name des Raums" type="text" maxLength={maximumRoomNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="create-room-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button type="submit" disabled={state.kind === 'saving'}>{state.kind === 'saving' ? 'Wird angelegt…' : 'Anlegen'}</Button>
      </Actions>
    </form>
  );
}

export function RenameRoomDialog({ room, onClose, onChanged }: RoomDialogProps) {
  return (
    <Dialog open={room !== null} title="Raum umbenennen" onClose={onClose}>
      {room && <RenameBody room={room} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function RenameBody({ room, onClose, onChanged }: { room: Room; onClose: () => void; onChanged: () => void }) {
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
        <Notice kind="success">Der Raum wurde umbenannt.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'rename-room-error' : undefined}>
      <FormField id="rename-room-name" name="name" label="Neuer Name" type="text" defaultValue={room.name}
        maxLength={maximumRoomNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="rename-room-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button type="submit" disabled={state.kind === 'saving'}>Speichern</Button>
      </Actions>
    </form>
  );
}

export function RoomGrantsDialog({ room, groups, onClose, onChanged }: RoomDialogProps & { groups: readonly RoomGroup[] }) {
  return (
    <Dialog open={room !== null} title="Freigaben" onClose={onClose}>
      {room && <GrantsBody room={room} groups={groups} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

// Every choice is saved right away; the dialog shows the outcome.
function GrantsBody({ room, groups, onClose, onChanged }: {
  room: Room; groups: readonly RoomGroup[]; onClose: () => void; onChanged: () => void;
}) {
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
      setMessage({ kind: 'success', text: `Die Freigabe für „${group.name}“ wurde gespeichert.` });
      onChanged();
    } else {
      setChosen((current) => ({ ...current, [group.id]: before }));
      setMessage({ kind: 'error', text: data.error ?? 'Die Freigabe konnte nicht gespeichert werden.' });
    }
  }

  return (
    <>
      <p>Wer darf <strong>{room.name}</strong> lesen oder beschreiben? Die Freigaben aller Gruppen eines Kontos addieren sich.</p>
      {groups.map((group) => (
        <div className="form-field" key={group.id}>
          <label htmlFor={`room-grant-${group.id}`}>{group.name}</label>
          <select className="form-input" id={`room-grant-${group.id}`} disabled={saving} value={chosen[group.id] ?? 'none'}
            onChange={(event) => void change(group, event.target.value as RoomAccess)}>
            {roomAccessLevels.map((level) => <option key={level.key} value={level.key}>{level.label}</option>)}
          </select>
        </div>
      ))}
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <Actions><Button type="button" disabled={saving} onClick={onClose}>Schließen</Button></Actions>
    </>
  );
}

const messagesText = (count: number) => count === 1 ? '1 Nachricht' : `${count} Nachrichten`;

export function DeleteRoomDialog({ room, onClose, onChanged }: RoomDialogProps) {
  return (
    <Dialog open={room !== null} title="Raum löschen" size="sm" onClose={onClose}>
      {room && <DeleteBody room={room} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ room, onClose, onChanged }: { room: Room; onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<{ removedMessages: number }>(roomUrl(room.id), onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Der Raum wurde gelöscht, mit {messagesText(state.data.removedMessages)}.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>Raum <strong>{room.name}</strong> mit {messagesText(room.messageCount)} endgültig löschen? Das lässt sich nicht
        rückgängig machen. Freigaben und Favoriten des Raums werden ebenfalls entfernt.</p>
      {state.kind === 'error' && <Notice kind="error" id="delete-room-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>Endgültig löschen</Button>
      </Actions>
    </>
  );
}
