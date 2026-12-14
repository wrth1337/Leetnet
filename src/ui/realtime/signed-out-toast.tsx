'use client';

import { usePathname } from 'next/navigation';
import { loginLocation } from '@/domain/return-path';
import { Toast } from '@/ui/components/toast';
import { useTexts } from '@/ui/i18n/language-provider';
import { useRealtime } from './connection';

// The session ended while the page stayed open: nothing on it is updated any more, and only signing in helps,
// so the message cannot be closed (docs/design-system.md, "End of session").
export function SignedOutToast() {
  const { status } = useRealtime();
  const texts = useTexts().common;
  const pathname = usePathname();
  if (status !== 'signed-out') return null;
  // A real page load: the root layout has to read the new session.
  return (
    <Toast kind="error" text={texts.sessionEnded}
      action={<a className="button button-sm toast-session" href={loginLocation('required', pathname)}>{texts.signIn}</a>} />
  );
}
