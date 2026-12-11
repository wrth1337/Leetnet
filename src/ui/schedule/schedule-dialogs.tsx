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
import { useTexts } from '@/ui/i18n/language-provider';

type Callbacks = { onClose: () => void; onChanged: () => void };

const itemUrl = (id: string) => `/schedule/items/${id}`;
const localInput = (time: string | null | undefined) => (time ? toBerlinLocalInput(new Date(time)) : '');

// Without `item` the dialog creates one.
export function ScheduleItemDialog({ open, item, onClose, onChanged }: Callbacks & { open: boolean; item?: ScheduleItem }) {
  const texts = useTexts().schedule.dialogs;
  return (
    <Dialog open={open} title={item ? texts.editTitle : texts.createTitle} onClose={onClose}>
      <ItemForm item={item} onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

function ItemForm({ item, onClose, onChanged }: Callbacks & { item?: ScheduleItem }) {
  const texts = useTexts().schedule.dialogs;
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
        <Notice kind="success">{item ? texts.saved : texts.created}</Notice>
        <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
      </>
    );
  }
  return (
    <form onSubmit={submit} aria-describedby={state.kind === 'error' ? `${id}-error` : undefined}>
      <FormField id={`${id}-title`} name="title" label={texts.title} type="text" defaultValue={item?.title}
        maxLength={maximumScheduleTitleLength} required />
      <div className="schedule-times">
        <FormField id={`${id}-start`} name="startsAt" label={texts.start} type="datetime-local"
          defaultValue={localInput(item?.startsAt)} required />
        <FormField id={`${id}-end`} name="endsAt" label={texts.end} type="datetime-local"
          defaultValue={localInput(item?.endsAt)} />
      </div>
      <FormField id={`${id}-location`} name="location" label={texts.location} type="text"
        defaultValue={item?.location ?? ''} maxLength={maximumScheduleLocationLength} />
      <div className="form-field">
        <label htmlFor={`${id}-description`}>{texts.description}</label>
        <textarea className="form-input" id={`${id}-description`} name="description" rows={4} value={description}
          maxLength={maximumScheduleDescriptionLength} aria-describedby={`${id}-description-help`}
          onChange={(event) => setDescription(event.target.value)} />
        <p id={`${id}-description-help`} className="form-help">
          {texts.help(length, maximumScheduleDescriptionLength)}
        </p>
      </div>
      {state.kind === 'error' && <Notice kind="error" id={`${id}-error`}>{state.message}</Notice>}
      <Actions>
        <Button variant="ghost" type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
        <Button variant="primary" type="submit" disabled={state.kind === 'saving'}>
          {state.kind === 'saving' ? texts.saving : item ? texts.save : texts.add}
        </Button>
      </Actions>
    </form>
  );
}

export function DeleteScheduleDialog({ item, onClose, onChanged }: Callbacks & { item: ScheduleItem | null }) {
  const texts = useTexts().schedule.dialogs;
  return (
    <Dialog open={item !== null} title={texts.deleteTitle} size="sm" onClose={onClose}>
      {item && <DeleteBody item={item} onClose={onClose} onChanged={onChanged} />}
    </Dialog>
  );
}

function DeleteBody({ item, onClose, onChanged }: Callbacks & { item: ScheduleItem }) {
  const texts = useTexts().schedule.dialogs;
  const { state, run } = useAction<unknown>(itemUrl(item.id), onChanged);
  if (state.kind === 'done') {
    return (
      <>
        <Notice kind="success">{texts.deleted}</Notice>
        <Actions><Button type="button" onClick={onClose}>{texts.close}</Button></Actions>
      </>
    );
  }
  return (
    <>
      <p>{texts.deleteBefore}<strong>{item.title}</strong>{texts.deleteAfter}</p>
      {state.kind === 'error' && <Notice kind="error">{state.message}</Notice>}
      <Actions>
        <Button type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
        <Button variant="danger" type="button" disabled={state.kind === 'saving'} onClick={() => void run(intentForm('delete'))}>
          {texts.deleteConfirm}
        </Button>
      </Actions>
    </>
  );
}
