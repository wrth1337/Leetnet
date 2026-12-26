'use client';

import { useRef, useState, type FormEvent } from 'react';
import { versionConflictReason, type VersionConflict } from '@/domain/edit-version';
import {
  maximumScreenSlideSeconds, minimumScreenSlideSeconds, rebaseScreenSettings, screenParts, type ScreenDraft,
  type ScreenPart, type ScreenSettings,
} from '@/domain/screen';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { Notice } from '@/ui/components/notice';
import { postForm } from '@/ui/components/post-form';
import { useKeptInputs, VersionConflictDialog } from '@/ui/components/version-conflict';
import { useTexts } from '@/ui/i18n/language-provider';
import { AdminHeader } from './admin-header';

type Setup = {
  settings: ScreenSettings & { version: number };
  // The pages everyone may read.
  pages: { id: string; title: string }[];
};

export function ScreenSettingsView({ setup }: {
  // null: could not be loaded.
  setup: Setup | null;
}) {
  const texts = useTexts().admin.screen;
  return (
    <>
      <AdminHeader view="screen" />
      <section className="admin-section admin-form" aria-label={texts.heading}>
        {setup === null ? <Notice kind="error">{texts.loadFailed}</Notice>
          : <ScreenSettingsForm settings={setup.settings} pages={setup.pages} />}
      </section>
    </>
  );
}

const draftOf = ({ hidden, seconds, pageIds }: ScreenSettings): ScreenDraft => ({ hidden, seconds: String(seconds), pageIds });

function ScreenSettingsForm({ settings, pages }: { settings: Setup['settings']; pages: Setup['pages'] }) {
  const texts = useTexts().admin.screen;
  // A chosen page that is no longer open to everyone is not offered, and saving drops it.
  const [values, setValues] = useState(() => draftOf(settings));
  // What the fields were filled from: the version the server is asked to change.
  const [base, setBase] = useState(() => ({ draft: draftOf(settings), version: settings.version }));
  const [conflict, setConflict] = useState<VersionConflict<ScreenSettings> | null>(null);
  const [state, setState] = useState<{ kind: 'form' | 'saving' | 'saved' } | { kind: 'error'; message: string }>({ kind: 'form' });
  const saveButton = useRef<HTMLButtonElement>(null);
  const { keep, keptInputs } = useKeptInputs(() => saveButton.current?.focus());

  const change = (next: Partial<ScreenDraft>) => {
    setValues((current) => ({ ...current, ...next }));
    setState({ kind: 'form' });
  };
  const toggled = <Item,>(list: readonly Item[], item: Item, on: boolean) =>
    (on ? [...list.filter((other) => other !== item), item] : list.filter((other) => other !== item));
  const show = (part: ScreenPart, shown: boolean) => change({ hidden: toggled(values.hidden, part, !shown) });
  const offered = (pageIds: readonly string[]) => pageIds.filter((id) => pages.some((page) => page.id === id));

  // One line per chosen entry; an empty field would look like a missing input.
  const listed = (chosen: readonly string[]) => chosen.join('\n') || texts.none;

  async function save(sent: ScreenDraft, version: number) {
    const form = new FormData();
    for (const part of screenParts) if (!sent.hidden.includes(part)) form.set(part, 'on');
    form.set('seconds', sent.seconds);
    for (const id of offered(sent.pageIds)) form.append('pageId', id);
    form.set('version', String(version));
    setState({ kind: 'saving' });
    const { ok, data } = await postForm('/admin/api/screen-settings', form);
    if (ok) {
      setBase({ draft: sent, version: Number(data.version) });
      setState({ kind: 'saved' });
    } else if (data.reason === versionConflictReason) {
      setConflict(data as unknown as VersionConflict<ScreenSettings>);
      setState({ kind: 'form' });
    } else {
      setState({ kind: 'error', message: data.error ?? texts.saveFailed });
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(values, base.version);
  }

  function loadNewer({ version, current }: VersionConflict<ScreenSettings>) {
    const titles = pages.filter((page) => values.pageIds.includes(page.id)).map((page) => page.title);
    keep([
      { label: texts.parts, value: listed(screenParts.filter((part) => !values.hidden.includes(part)).map((part) => texts.part[part])) },
      { label: texts.seconds, value: values.seconds },
      { label: texts.pages, value: listed(titles) },
    ]);
    setValues(draftOf(current));
    setBase({ draft: draftOf(current), version });
    setConflict(null);
  }

  // Saves on top of the version the dialog showed; a third save in between is asked about again.
  async function overwrite({ version, current }: VersionConflict<ScreenSettings>) {
    const next = rebaseScreenSettings(values, base.draft, draftOf(current));
    setValues(next);
    setBase({ draft: draftOf(current), version });
    setConflict(null);
    await save(next, version);
    saveButton.current?.focus();
  }

  return (
    <>
      {keptInputs}
      <form onSubmit={submit} aria-describedby={state.kind === 'error' ? 'screen-error' : undefined}>
        <fieldset className="screen-parts">
          <legend>{texts.parts}</legend>
          {screenParts.map((part) => (
            <label key={part}>
              <input type="checkbox" name={part} checked={!values.hidden.includes(part)}
                onChange={(event) => show(part, event.target.checked)} />
              {texts.part[part]}
            </label>
          ))}
        </fieldset>
        <FormField id="screen-seconds" name="seconds" label={texts.seconds} type="number" required
          min={minimumScreenSlideSeconds} max={maximumScreenSlideSeconds} value={values.seconds}
          onChange={(event) => change({ seconds: event.target.value })} />
        <fieldset className="screen-parts" aria-describedby="screen-pages-help">
          <legend>{texts.pages}</legend>
          <p id="screen-pages-help" className="form-help">{pages.length > 0 ? texts.pagesHelp : texts.noPages}</p>
          {pages.map((page) => (
            <label key={page.id}>
              <input type="checkbox" name="pageId" value={page.id} checked={values.pageIds.includes(page.id)}
                onChange={(event) => change({ pageIds: toggled(values.pageIds, page.id, event.target.checked) })} />
              {page.title}
            </label>
          ))}
        </fieldset>
        {state.kind === 'saved' && <Notice kind="success">{texts.saved}</Notice>}
        {state.kind === 'error' && <Notice kind="error" id="screen-error">{state.message}</Notice>}
        <div className="admin-form-actions">
          <Button ref={saveButton} variant="primary" type="submit" disabled={state.kind === 'saving'}>{texts.save}</Button>
        </div>
      </form>
      {conflict && (
        <VersionConflictDialog changedBy={conflict.changedBy} changedAt={conflict.changedAt}
          onLoad={() => loadNewer(conflict)} onOverwrite={() => void overwrite(conflict)}
          onClose={() => setConflict(null)} />
      )}
    </>
  );
}
