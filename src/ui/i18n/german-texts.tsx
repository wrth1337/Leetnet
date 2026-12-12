'use client';

// Loaded on demand by `LanguageProvider`, so these texts are a file of their own in the browser.
import type { ReactNode } from 'react';
import { registerTexts } from '@/domain/i18n/texts';
import { de } from '@/domain/i18n/texts-de';

registerTexts('de', de);

export default function GermanTexts({ children }: { children: ReactNode }) {
  return children;
}
