'use client';

// Switching loads the page anew, so server and browser answer in the new language together. What switched it is
// remembered across that load, to put the focus back and to report success there.
import { useEffect } from 'react';
import type { Language } from '@/domain/i18n/languages';

export type LanguageControl = 'switch' | 'account';

const storageKey = 'leetnet-language-switched';

// Returns the message of the server if the choice was not saved; otherwise the page is already loading again.
export async function switchLanguage(language: Language, control: LanguageControl, unreachable: string): Promise<string | null> {
  const body = new FormData();
  body.set('language', language);
  try {
    const response = await fetch('/language', { method: 'POST', body });
    if (!response.ok) return ((await response.json()) as { error?: string }).error ?? unreachable;
  } catch {
    return unreachable;
  }
  try {
    sessionStorage.setItem(storageKey, control);
  } catch {
    // Without storage only the focus and the message are missing.
  }
  window.location.reload();
  return null;
}

// Calls `restore` once, if `control` was what switched the language before this page loaded.
export function useAfterLanguageSwitch(control: LanguageControl, restore: () => void) {
  useEffect(() => {
    // After the other effects of the page have run, so none of them takes the focus away again.
    const frame = requestAnimationFrame(() => {
      try {
        if (sessionStorage.getItem(storageKey) !== control) return;
        sessionStorage.removeItem(storageKey);
      } catch {
        return;
      }
      restore();
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- The effect runs once; the choice is read when the page has loaded.
  }, []);
}
