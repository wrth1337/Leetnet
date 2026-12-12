'use client';

// Loaded on demand by `LanguageProvider`, so these texts are a file of their own in the browser.
import type { ReactNode } from 'react';
import { registerTexts } from '@/domain/i18n/texts';
import { en } from '@/domain/i18n/texts-en';

registerTexts('en', en);

export default function EnglishTexts({ children }: { children: ReactNode }) {
  return children;
}
