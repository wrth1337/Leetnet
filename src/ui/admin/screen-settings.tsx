'use client';

import { useState } from 'react';
import type { FormFailureCode } from '@/domain/form-failure';
import type { Texts } from '@/domain/i18n/texts';
import {
  maximumScreenSlideSeconds, minimumScreenSlideSeconds, screenParts, type ScreenPart, type ScreenSettings,
} from '@/domain/screen';
import { Button } from '@/ui/components/button';
import { FormField } from '@/ui/components/form';
import { FormFailureNotice } from '@/ui/components/form-failure-notice';
import { Notice } from '@/ui/components/notice';
import { AdminHeader } from './admin-header';

export function ScreenSettingsView({ texts, setup, status, failure }: {
  texts: Texts['admin']['screen'];
  // null: could not be loaded.
  setup: { settings: ScreenSettings; pages: { id: string; title: string }[] } | null;
  status?: 'saved' | 'invalid';
  failure?: FormFailureCode;
}) {
  return (
    <>
      <AdminHeader view="screen" />
      <section className="admin-section admin-form" aria-label={texts.heading}>
        {status === 'saved' && <Notice kind="success">{texts.saved}</Notice>}
        {status === 'invalid' && <Notice kind="error">{texts.invalid}</Notice>}
        <FormFailureNotice code={failure} id="screen-error" />
        {setup === null ? <Notice kind="error">{texts.loadFailed}</Notice>
          : <ScreenSettingsForm texts={texts} settings={setup.settings} pages={setup.pages} />}
      </section>
    </>
  );
}

function ScreenSettingsForm({ texts, settings, pages }: {
  texts: Texts['admin']['screen'];
  settings: ScreenSettings;
  // The pages everyone may read.
  pages: { id: string; title: string }[];
}) {
  const [hidden, setHidden] = useState<ReadonlySet<ScreenPart>>(() => new Set(settings.hidden));
  // A chosen page that is no longer open to everyone is not offered, and saving drops it.
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(settings.pageIds));
  const show = (part: ScreenPart, shown: boolean) => setHidden((current) => {
    const next = new Set(current);
    if (shown) next.delete(part);
    else next.add(part);
    return next;
  });
  const choose = (id: string, checked: boolean) => setChosen((current) => {
    const next = new Set(current);
    if (checked) next.add(id);
    else next.delete(id);
    return next;
  });
  return (
    <form action="/admin/api/screen-settings" method="post">
      <fieldset className="screen-parts">
        <legend>{texts.parts}</legend>
        {screenParts.map((part) => (
          <label key={part}>
            <input type="checkbox" name={part} checked={!hidden.has(part)} onChange={(event) => show(part, event.target.checked)} />
            {texts.part[part]}
          </label>
        ))}
      </fieldset>
      <FormField id="screen-seconds" name="seconds" label={texts.seconds} type="number" required
        min={minimumScreenSlideSeconds} max={maximumScreenSlideSeconds} defaultValue={settings.seconds} />
      <fieldset className="screen-parts" aria-describedby="screen-pages-help">
        <legend>{texts.pages}</legend>
        <p id="screen-pages-help" className="form-help">{pages.length > 0 ? texts.pagesHelp : texts.noPages}</p>
        {pages.map((page) => (
          <label key={page.id}>
            <input type="checkbox" name="pageId" value={page.id} checked={chosen.has(page.id)}
              onChange={(event) => choose(page.id, event.target.checked)} />
            {page.title}
          </label>
        ))}
      </fieldset>
      <div className="admin-form-actions"><Button variant="primary" type="submit">{texts.save}</Button></div>
    </form>
  );
}
