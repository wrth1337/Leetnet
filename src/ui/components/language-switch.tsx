'use client';

import { useRef, useState } from 'react';
import { languages, type Language } from '@/domain/i18n/languages';
import { languageNames } from '@/domain/i18n/texts';
import { useLanguage, useStoredLanguage, useTexts } from '@/ui/i18n/language-provider';
import { switchLanguage, useAfterLanguageSwitch } from '@/ui/i18n/switch-language';
import { Segmented } from './segmented';
import { useShowToast } from './toast';

const options = languages.map((value) => ({ value, label: value.toUpperCase(), accessibleName: languageNames[value], lang: value }));

// "DE | EN" in the sidebar and under the sign-in form. `reveal` makes the switch visible again where it sits
// behind a menu.
export function LanguageSwitch({ reveal }: { reveal?: () => void }) {
  const language = useLanguage();
  const stored = useStoredLanguage();
  const texts = useTexts().language;
  const showToast = useShowToast();
  const [busy, setBusy] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useAfterLanguageSwitch('switch', () => {
    const active = () => container.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    // Hidden elements cannot take the focus.
    if (active()?.checkVisibility()) return active()?.focus();
    reveal?.();
    requestAnimationFrame(() => active()?.focus());
  });

  async function choose(next: Language) {
    // The language shown may only follow the browser; choosing it saves it.
    if (busy || next === stored) return;
    setBusy(true);
    const error = await switchLanguage(next, 'switch', texts.unreachable);
    if (error === null) return;
    setBusy(false);
    showToast('error', error);
  }

  return (
    <div ref={container} className="language-switch">
      <Segmented label={texts.label} options={options} value={language} onChange={(next) => void choose(next)} />
    </div>
  );
}
