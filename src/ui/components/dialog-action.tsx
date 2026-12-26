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

// Without an answer the change may or may not have happened: `reload` then fetches what is there now. Pass it
// where `onChanged` does more than reloading. `unknown` names what to check, where the general text is not enough.
export function useAction<T>(url: string, onChanged: () => void, { reload = onChanged, unknown }: {
  reload?: () => void;
  unknown?: string;
} = {}) {
  const [state, setState] = useState<State<T>>({ kind: 'form' });
  const texts = useTexts().common;
  useDialogBusy(state.kind === 'saving');
  // Resolves with the answer, for a caller that reads more of it than the message.
  async function run(form: FormData): Promise<PostResult> {
    setState({ kind: 'saving' });
    const result = await postForm(url, form);
    const { ok, unreachable, data } = result;
    if (ok) {
      setState({ kind: 'done', data: data as T });
      onChanged();
    } else if (unreachable) {
      setState({ kind: 'error', message: unknown ?? texts.outcomeUnknown });
      // A reload that gets no answer either would leave the page, and with it this message.
      if (await answers()) reload();
    } else {
      setState({ kind: 'error', message: data.error ?? texts.changeFailed, reason: data.reason });
    }
    return result;
  }
  return { state, run, reset: () => setState({ kind: 'form' }) };
}

const answers = () => fetch(window.location.href, { method: 'HEAD', cache: 'no-store' }).then((response) => response.ok, () => false);

export function Actions({ children }: { children: ReactNode }) {
  return <div className="dialog-actions">{children}</div>;
}

export function intentForm(intent: string) {
  const form = new FormData();
  form.set('intent', intent);
  return form;
}

