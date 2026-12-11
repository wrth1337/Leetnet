'use client';

import { useRef } from 'react';
import { Button } from '@/ui/components/button';
import { UploadIcon } from '@/ui/icons';
import { useTexts } from '@/ui/i18n/language-provider';
import { startUploads, type UploadTarget } from './uploads';

// Opens the file selection of the browser for several files.
// `variant`: only the one in the category head is the main action of the view.
export function UploadButton({ target, variant = 'primary' }: { target: UploadTarget; variant?: 'primary' | 'secondary' }) {
  const input = useRef<HTMLInputElement>(null);
  const t = useTexts().files;
  return (
    <>
      <Button type="button" variant={variant} onClick={() => input.current?.click()}>
        <UploadIcon />
        {t.uploads.upload}
      </Button>
      <input ref={input} type="file" multiple hidden onChange={(event) => {
        startUploads(target, Array.from(event.currentTarget.files ?? []));
        // The same file can be chosen again.
        event.currentTarget.value = '';
      }} />
    </>
  );
}
