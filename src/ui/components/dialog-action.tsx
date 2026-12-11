'use client';

import { useState, type ReactNode } from 'react';
import { useDialogBusy } from '@/ui/components/dialog';
import { useTexts } from '@/ui/i18n/language-provider';
import { postForm, type PostResult } from './post-form';

// "Action in the dialog, result in the dialog": form -> saving -> done (result) or error, all inside the dialog.
type State<T> =
  | { kind: 'form' }
  | { kind: 'saving' }
  | { kind: 'done'; data: T }
  | { kind: 'error'; message: string; reason?: string };

export function useAction<T>(url: string, onChanged: () => void) {
  const [state, setState] = useState<State<T>>({ kind: 'form' });
  const failed = useTexts().common.changeFailed;
  useDialogBusy(state.kind === 'saving');
  async function run(form: FormData) {
    setState({ kind: 'saving' });
    const { ok, data }: PostResult = await postForm(url, form);
    if (ok) {
      setState({ kind: 'done', data: data as T });
      onChanged();
    } else {
      setState({ kind: 'error', message: data.error ?? failed, reason: data.reason });
    }
  }
  return { state, run, reset: () => setState({ kind: 'form' }) };
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className="dialog-actions">{children}</div>;
}

export function intentForm(intent: string) {
  const form = new FormData();
  form.set('intent', intent);
  return form;
}

