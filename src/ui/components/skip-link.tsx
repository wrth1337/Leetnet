'use client';

import { useTexts } from '@/ui/i18n/language-provider';

export function SkipLink() {
  return <a className="skip-link" href="#start">{useTexts().common.skipToContent}</a>;
}
