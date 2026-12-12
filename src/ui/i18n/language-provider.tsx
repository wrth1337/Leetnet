'use client';

import dynamic from 'next/dynamic';
import { createContext, useContext, type ReactNode } from 'react';
import { defaultLanguage, type Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';

const LanguageContext = createContext<{ language: Language; stored: Language | null }>({ language: defaultLanguage, stored: null });

const GermanTexts = dynamic(() => import('./german-texts'));
const EnglishTexts = dynamic(() => import('./english-texts'));

// Set once by the root layout with the language of the request. The browser downloads the texts of that language
// alone; what is inside renders once they are there.
export function LanguageProvider({ language, stored, children }: { language: Language; stored: Language | null; children: ReactNode }) {
  const LoadedTexts = language === 'en' ? EnglishTexts : GermanTexts;
  return (
    <LanguageContext.Provider value={{ language, stored }}>
      <LoadedTexts>{children}</LoadedTexts>
    </LanguageContext.Provider>
  );
}

export const useLanguage = () => useContext(LanguageContext).language;

// The saved choice; null while the language shown has not been chosen.
export const useStoredLanguage = () => useContext(LanguageContext).stored;

export const useTexts = () => textsFor(useLanguage());
