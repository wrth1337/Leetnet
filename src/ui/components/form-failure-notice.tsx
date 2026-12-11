'use client';

import type { FormFailureCode } from '@/domain/form-failure';
import { Notice } from '@/ui/components/notice';
import { useTexts } from '@/ui/i18n/language-provider';

// Feedback for a form that was sent without JavaScript and came back with `?error=`.
export function FormFailureNotice({ code, id }: { code?: FormFailureCode; id?: string }) {
  const messages = useTexts().common.formFailures;
  return code ? <Notice kind="error" id={id}>{messages[code]}</Notice> : null;
}
