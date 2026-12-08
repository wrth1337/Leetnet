'use client';

import type { FormEvent } from 'react';
import { defaultGroupColor } from '@/domain/group-colors';
import { maximumGroupNameLength } from '@/domain/group-name';
import { ColorSwatches } from '@/ui/components/color-swatches';
import { Dialog } from '@/ui/components/dialog';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { Notice } from '@/ui/components/notice';

export type DialogGroup = { id: string; name: string; memberCount: number };

const groupUrl = (id: string) => `/admin/api/groups/${id}`;

export function CreateGroupDialog({ open, onClose, onChanged, onCreated }: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
  onCreated: (id: string) => void;
}) {
  return (
    <Dialog open={open} title="Gruppe anlegen" onClose={onClose}>
      <CreateBody onClose={onClose} onChanged={onChanged} onCreated={onCreated} />
    </Dialog>
  );
}

function CreateBody({ onClose, onChanged, onCreated }: { onClose: () => void; onChanged: () => void; onCreated: (id: string) => void }) {
  const { state, run } = useAction<{ id: string }>('/admin/api/groups', onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(new FormData(event.currentTarget));
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Die Gruppe wurde angelegt. Sie hat noch keine Mitglieder und keine Freigaben.</Notice>
        <Actions><Button type="button" onClick={() => { onCreated(state.data.id); onClose(); }}>Gruppe öffnen</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'create-group-error' : undefined}>
      <FormField id="create-group-name" name="name" label="Name der Gruppe" type="text" maxLength={maximumGroupNameLength} required />
      <ColorSwatches name="color" defaultValue={defaultGroupColor} />
      {state.kind === 'error' && <Notice kind="error" id="create-group-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button type="submit" disabled={state.kind === 'saving'}>{state.kind === 'saving' ? 'Wird angelegt…' : 'Anlegen'}</Button>
      </Actions>
    </form>
  );
}

export function RenameGroupDialog({ group, onClose, onChanged }: {
  group: DialogGroup | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  return (
    <Dialog open={group !== null} title="Gruppe umbenennen" onClose={onClose}>
      {group && <RenameBody group={group} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function RenameBody({ group, onClose, onChanged }: { group: DialogGroup; onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<unknown>(groupUrl(group.id), onChanged);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    form.set('intent', 'rename');
    void run(form);
  }
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Die Gruppe wurde umbenannt.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'rename-group-error' : undefined}>
      <FormField id="rename-group-name" name="name" label="Neuer Name" type="text" defaultValue={group.name}
        maxLength={maximumGroupNameLength} required />
      {state.kind === 'error' && <Notice kind="error" id="rename-group-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button type="submit" disabled={state.kind === 'saving'}>Speichern</Button>
      </Actions>
    </form>
  );
}

const membersText = (count: number) => count === 0 ? 'keine Mitglieder' : count === 1 ? '1 Mitglied' : `${count} Mitglieder`;

export function DeleteGroupDialog({ group, onClose, onChanged }: {
  group: DialogGroup | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  return (
    <Dialog open={group !== null} title="Gruppe löschen" size="sm" onClose={onClose}>
      {group && <DeleteBody group={group} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ group, onClose, onChanged }: { group: DialogGroup; onClose: () => void; onChanged: () => void }) {
  const { state, run } = useAction<{ removedMembers: number }>(groupUrl(group.id), onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Die Gruppe wurde gelöscht; {membersText(state.data.removedMembers)} {state.data.removedMembers === 1 ? 'wurde' : 'wurden'} entfernt.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>Gruppe <strong>{group.name}</strong> mit {membersText(group.memberCount)} endgültig löschen? Das lässt sich nicht rückgängig machen.
        Mitgliedschaften und Freigaben der Gruppe werden entfernt; die Konten bleiben bestehen, verlieren aber die Rechte, die nur diese Gruppe gewährt hat.</p>
      {state.kind === 'error' && <Notice kind="error" id="delete-group-error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>Endgültig löschen</Button>
      </Actions>
    </>
  );
}
