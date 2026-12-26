'use client';

import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { rebaseFields, versionConflictReason, type VersionConflict } from '@/domain/edit-version';
import {
  maximumScheduleDescriptionLength, maximumScheduleLocationLength, maximumScheduleTitleLength, parseBerlinLocalTime, toBerlinLocalInput,
  type ScheduleItem,
} from '@/domain/schedule';
import { characterCount, normalizeLineBreaks } from '@/domain/text';
import { formatTableTime } from '@/domain/time-format';
import { Button } from '@/ui/components/button';
import { Dialog } from '@/ui/components/dialog';
import { Actions, intentForm, useAction } from '@/ui/components/dialog-action';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { KeptInput, VersionConflictDialog, type KeptField } from '@/ui/components/version-conflict';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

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

// The fields as the form holds them.
type Draft = { title: string; startsAt: string; endsAt: string; location: string; description: string };
type Stored = Pick<ScheduleItem, 'title' | 'startsAt' | 'endsAt' | 'location' | 'description'>;

const draftOf = (item?: Stored): Draft => ({
  title: item?.title ?? '', startsAt: localInput(item?.startsAt), endsAt: localInput(item?.endsAt),
  location: item?.location ?? '', description: item?.description ?? '',
});

function ItemForm({ item, onClose, onChanged }: Callbacks & { item?: ScheduleItem }) {
  const language = useLanguage();
  const texts = useTexts().schedule.dialogs;
  const { state, run, reset } = useAction<unknown>(item ? itemUrl(item.id) : '/schedule/items', onChanged);
  const [values, setValues] = useState(() => draftOf(item));
  // What the fields were filled from: the version the server is asked to change.
  const [base, setBase] = useState(() => ({ draft: draftOf(item), version: item?.version }));
  const [conflict, setConflict] = useState<VersionConflict<Stored> | null>(null);
  // Own inputs replaced by a newer version; each stays until it is hidden.
  const [kept, setKept] = useState<{ id: number; fields: KeptField[] }[]>([]);
  const keptCount = useRef(0);
  const saveButton = useRef<HTMLButtonElement>(null);
  const length = characterCount(normalizeLineBreaks(values.description));
  const id = item ? 'edit-schedule' : 'create-schedule';
  const change = (field: keyof Draft) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
  };
  // The save button was disabled when the dialog opened, so the dialog cannot give the focus back by itself.
  const focusSaveButton = () => requestAnimationFrame(() => saveButton.current?.focus());

  // Times as the rest of the interface spells them.
  const shown = (value: string, field: keyof Draft) => {
    const time = field === 'startsAt' || field === 'endsAt' ? parseBerlinLocalTime(value) : null;
    return time ? formatTableTime(language, time) : value;
  };

  async function save(sent: Draft, version: number | undefined) {
    const form = new FormData();
    for (const [field, value] of Object.entries(sent)) form.set(field, value);
    if (item) {
      form.set('intent', 'update');
      form.set('version', String(version));
    }
    const { data } = await run(form);
    if (data.reason === versionConflictReason) setConflict(data as unknown as VersionConflict<Stored>);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(values, base.version);
  }

  function loadNewer({ version, current }: VersionConflict<Stored>) {
    const labels: Record<keyof Draft, string> = {
      title: texts.title, startsAt: texts.start, endsAt: texts.end, location: texts.location, description: texts.description,
    };
    const fields = (Object.keys(labels) as (keyof Draft)[])
      .map((field) => ({ label: labels[field], value: shown(values[field], field) }));
    keptCount.current += 1;
    setKept((all) => [...all, { id: keptCount.current, fields }]);
    setValues(draftOf(current));
    setBase({ draft: draftOf(current), version });
    setConflict(null);
    reset();
  }

  // Saves on top of the version the dialog showed; a third save in between is asked about again.
  async function overwrite({ version, current }: VersionConflict<Stored>) {
    const next = rebaseFields(values, base.draft, draftOf(current));
    setValues(next);
    setBase({ draft: draftOf(current), version });
    setConflict(null);
    await save(next, version);
    focusSaveButton();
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
    <>
      {kept.map((entry) => (
        <KeptInput key={entry.id} fields={entry.fields} onHide={() => {
          setKept((all) => all.filter((other) => other.id !== entry.id));
          document.getElementById(`${id}-title`)?.focus();
        }} />
      ))}
      <form onSubmit={submit} aria-describedby={state.kind === 'error' ? `${id}-error` : undefined}>
        <FormField id={`${id}-title`} name="title" label={texts.title} type="text" value={values.title} onChange={change('title')}
          maxLength={maximumScheduleTitleLength} required />
        <div className="schedule-times">
          <FormField id={`${id}-start`} name="startsAt" label={texts.start} type="datetime-local"
            value={values.startsAt} onChange={change('startsAt')} required />
          <FormField id={`${id}-end`} name="endsAt" label={texts.end} type="datetime-local"
            value={values.endsAt} onChange={change('endsAt')} />
        </div>
        <FormField id={`${id}-location`} name="location" label={texts.location} type="text"
          value={values.location} onChange={change('location')} maxLength={maximumScheduleLocationLength} />
        <div className="form-field">
          <label htmlFor={`${id}-description`}>{texts.description}</label>
          <textarea className="form-input" id={`${id}-description`} name="description" rows={4} value={values.description}
            maxLength={maximumScheduleDescriptionLength} aria-describedby={`${id}-description-help`}
            onChange={change('description')} />
          <p id={`${id}-description-help`} className="form-help">
            {texts.help(length, maximumScheduleDescriptionLength)}
          </p>
        </div>
        {state.kind === 'error' && <Notice kind="error" id={`${id}-error`}>{state.message}</Notice>}
        <Actions>
          <Button variant="ghost" type="button" disabled={state.kind === 'saving'} onClick={onClose}>{texts.cancel}</Button>
          <Button ref={saveButton} variant="primary" type="submit" disabled={state.kind === 'saving'}>
            {state.kind === 'saving' ? texts.saving : item ? texts.save : texts.add}
          </Button>
        </Actions>
      </form>
      {conflict && (
        <VersionConflictDialog changedBy={conflict.changedBy} changedAt={conflict.changedAt}
          onLoad={() => loadNewer(conflict)} onOverwrite={() => void overwrite(conflict)}
          onClose={() => { setConflict(null); focusSaveButton(); }} />
      )}
    </>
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
