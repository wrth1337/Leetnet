'use client';

import { useState, type FormEvent } from 'react';
import {
  maximumScheduleDescriptionLength, maximumScheduleLocationLength, maximumScheduleTitleLength, toBerlinLocalInput,
  type ScheduleItem,
} from '@/domain/schedule';
import { characterCount, normalizeLineBreaks } from '@/domain/text';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';

type Callbacks = { onClose: () => void; onChanged: () => void };

const itemUrl = (id: string) => `/schedule/items/${id}`;
const localInput = (time: string | null | undefined) => (time ? toBerlinLocalInput(new Date(time)) : '');

// Without `item` the dialog creates one.
export function ScheduleItemDialog({ open, item, onClose, onChanged }: Callbacks & { open: boolean; item?: ScheduleItem }) {
  return (
    <Dialog open={open} title={item ? 'Programmpunkt bearbeiten' : 'Programmpunkt anlegen'} onClose={onClose}>
      <ItemForm item={item} onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

function ItemForm({ item, onClose, onChanged }: Callbacks & { item?: ScheduleItem }) {
  const { state, run } = useAction<unknown>(item ? itemUrl(item.id) : '/schedule/items', onChanged);
  const [description, setDescription] = useState(item?.description ?? '');
  const length = characterCount(normalizeLineBreaks(description));
  const id = item ? 'edit-schedule' : 'create-schedule';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (item) form.set('intent', 'update');
    void run(form);
  }

  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{item ? 'Der Programmpunkt wurde gespeichert.' : 'Der Programmpunkt wurde angelegt.'}</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? `${id}-error` : undefined}>
      <FormField id={`${id}-title`} name="title" label="Titel" type="text" defaultValue={item?.title}
        maxLength={maximumScheduleTitleLength} required />
      <div className="schedule-times">
        <FormField id={`${id}-start`} name="startsAt" label="Beginn" type="datetime-local"
          defaultValue={localInput(item?.startsAt)} required />
        <FormField id={`${id}-end`} name="endsAt" label="Ende (optional)" type="datetime-local"
          defaultValue={localInput(item?.endsAt)} />
      </div>
      <FormField id={`${id}-location`} name="location" label="Ort (optional)" type="text"
        defaultValue={item?.location ?? ''} maxLength={maximumScheduleLocationLength} />
      <div className="form-field">
        <label htmlFor={`${id}-description`}>Beschreibung (optional)</label>
        <textarea className="form-input" id={`${id}-description`} name="description" rows={4} value={description}
          maxLength={maximumScheduleDescriptionLength} aria-describedby={`${id}-description-help`}
          onChange={(event) => setDescription(event.target.value)} />
        <p id={`${id}-description-help`} className="form-help">
          **fett**, *kursiv*, [Text](https://…) und Listen mit „- “ · {length} / {maximumScheduleDescriptionLength} Zeichen
        </p>
      </div>
      {state.kind === 'error' && <Notice kind="error" id={`${id}-error`}>{state.message}</Notice>}
      <Actions>
        <Button variant="ghost" type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button variant="primary" type="submit" disabled={state.kind === 'saving'}>
          {state.kind === 'saving' ? 'Wird gespeichert…' : item ? 'Speichern' : 'Anlegen'}
        </Button>
      </Actions>
    </form>
  );
}

export function DeleteScheduleDialog({ item, onClose, onChanged }: Callbacks & { item: ScheduleItem | null }) {
  return (
    <Dialog open={item !== null} title="Programmpunkt löschen" size="sm" onClose={onClose}>
      {item && <DeleteBody item={item} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ item, onClose, onChanged }: Callbacks & { item: ScheduleItem }) {
  const { state, run } = useAction<unknown>(itemUrl(item.id), onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">Der Programmpunkt wurde gelöscht.</Notice>
        <Actions><Button type="button" onClick={onClose}>Schließen</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>Programmpunkt <strong>{item.title}</strong> endgültig löschen? Das lässt sich nicht rückgängig machen.</p>
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>Abbrechen</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>
          Endgültig löschen
        </Button>
      </Actions>
    </>
  );
}
