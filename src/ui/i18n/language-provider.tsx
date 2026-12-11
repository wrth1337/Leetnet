'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { defaultLanguage, type Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';

const LanguageContext = createContext<{ language: Language; stored: Language | null }>({ language: defaultLanguage, stored: null });

// Set once by the root layout with the language of the request. Only the code travels to the browser; the texts
// are part of its bundle.
export function LanguageProvider({ language, stored, children }: { language: Language; stored: Language | null; children: ReactNode }) {
  return <LanguageContext.Provider value={{ language, stored }}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext).language;

// The saved choice; null while the language shown has not been chosen.
export const useStoredLanguage = () => useContext(LanguageContext).stored;

export const useTexts = () => textsFor(useLanguage());
