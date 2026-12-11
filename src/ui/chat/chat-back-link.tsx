'use client';

import { useTexts } from '@/ui/i18n/language-provider';
import { BackIcon } from '@/ui/icons';
import { AppLink } from '@/ui/components/app-link';

// Only shown on narrow screens, where the list and the conversation are separate views.
export function ChatBackLink() {
  const texts = useTexts().chat;
  return (
    <AppLink className="button button-ghost icon-button chat-back" href="/chat" aria-label={texts.back}>
      <BackIcon />
    </AppLink>
  );
}
