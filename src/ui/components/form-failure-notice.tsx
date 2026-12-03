import type { FormFailureCode } from '@/domain/form-failure';
import { Notice } from '@/ui/components/notice';

const messages: Record<FormFailureCode, string> = {
  forbidden: 'Du hast dafür kein Recht. Es wurde nichts geändert.',
  'not-found': 'Der Eintrag existiert nicht mehr. Lade die Seite neu.',
  conflict: 'Das passt nicht mehr zum aktuellen Stand. Lade die Seite neu und versuche es erneut.',
  invalid: 'Die Eingabe war ungültig. Es wurde nichts geändert.',
  failed: 'Die Änderung konnte nicht gespeichert werden. Versuche es erneut.',
};

// Feedback for a form that was sent without JavaScript and came back with `?error=`.
export function FormFailureNotice({ code, id }: { code?: FormFailureCode; id?: string }) {
  return code ? <Notice kind="error" id={id}>{messages[code]}</Notice> : null;
}
