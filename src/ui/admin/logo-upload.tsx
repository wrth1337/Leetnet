'use client';

// The file field of the logo form. The browser's own file control stays hidden: its text and look follow the
// browser, not the language and the skin. A button opens the selection, and the chosen name stands beside it.
import { useRef, useState } from 'react';
import type { Texts } from '@/domain/i18n/texts';
import { Button } from '@/ui/components/button';

export function LogoUpload({ texts, replace, invalid }: { texts: Texts['admin']['settings']; replace: boolean; invalid: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState<string | null>(null);
  return (
    <form action="/admin/api/party-logo" method="post" encType="multipart/form-data">
      <div className="form-field">
        <span id="party-logo-label">{texts.logoLabel}</span>
        <input ref={input} type="file" name="logo" hidden aria-label={texts.logoLabel} accept="image/png,image/jpeg,image/webp"
          onChange={(event) => setName(event.target.files?.[0]?.name ?? null)} />
        <div className="logo-choose">
          <Button type="button" aria-describedby={invalid ? 'party-logo-help logo-error' : 'party-logo-help'} onClick={() => input.current?.click()}>
            {texts.logoChoose}
          </Button>
          <span className="form-help">{name ?? texts.logoNoneChosen}</span>
        </div>
        <p id="party-logo-help" className="form-help">{texts.logoHelp}</p>
      </div>
      <div className="admin-form-actions"><Button type="submit" disabled={name === null}>{replace ? texts.logoReplace : texts.logoUpload}</Button></div>
    </form>
  );
}
