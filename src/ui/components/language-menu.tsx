'use client';

import { useRef, useState } from 'react';
import { languages, type Language } from '@/domain/i18n/languages';
import { languageNames } from '@/domain/i18n/texts';
import { useLanguage, useStoredLanguage, useTexts } from '@/ui/i18n/language-provider';
import { switchLanguage, useAfterLanguageSwitch } from '@/ui/i18n/switch-language';
import { GlobeIcon } from '@/ui/icons';
import { DisclosureMenu } from './disclosure-menu';
import { MenuChoiceEntry, MenuOptions } from './menu-choice';
import { useShowToast } from './toast';

function useChooseLanguage() {
  const stored = useStoredLanguage();
  const texts = useTexts().language;
  const showToast = useShowToast();
  const [busy, setBusy] = useState(false);
  return async function choose(next: Language) {
    // The language shown may only follow the browser; choosing it saves it.
    if (busy || next === stored) return;
    setBusy(true);
    const error = await switchLanguage(next, 'menu', texts.unreachable);
    if (error === null) return;
    setBusy(false);
    showToast('error', error);
  };
}

// The languages, each in its own name.
const languageOptions = languages.map((value) => ({ value, label: languageNames[value], lang: value }));

// "Language: English" in the user menu; the list opens below it.
export function LanguageMenuEntry({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const language = useLanguage();
  const texts = useTexts().language;
  const choose = useChooseLanguage();
  return (
    <MenuChoiceEntry label={texts.current(languageNames[language])} open={open} onToggle={onToggle}
      groupLabel={texts.label} options={languageOptions} value={language} onChoose={(next) => void choose(next)} />
  );
}

// The small globe button of the sign-in page, where there is no user menu.
export function LanguageMenu() {
  const language = useLanguage();
  const texts = useTexts().language;
  const choose = useChooseLanguage();
  const container = useRef<HTMLDivElement>(null);
  useAfterLanguageSwitch('menu', () => container.current?.querySelector<HTMLElement>('.disclosure-button')?.focus());
  return (
    <div ref={container} className="language-menu">
      <DisclosureMenu
        accessibleName={texts.current(languageNames[language])}
        buttonClassName="language-menu-button"
        label={<><GlobeIcon /><span>{language.toUpperCase()}</span></>}
      >
        <li><MenuOptions groupLabel={texts.label} options={languageOptions} value={language} onChoose={(next) => void choose(next)} /></li>
      </DisclosureMenu>
    </div>
  );
}
