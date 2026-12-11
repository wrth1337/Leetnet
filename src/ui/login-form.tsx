'use client';

import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { FormField } from '@/ui/components/form';
import { LanguageSwitch } from '@/ui/components/language-switch';
import { Notice } from '@/ui/components/notice';
import { useTexts } from '@/ui/i18n/language-provider';

export function LoginForm({ message, messageKind = 'error', returnPath }: {
  message?: string;
  messageKind?: 'error' | 'info';
  returnPath?: string | null;
}) {
  const texts = useTexts().login;
  const notice = message && <Notice kind={messageKind} id="login-message">{message}</Notice>;
  return (
    <Card className="login-card" id="login" tabIndex={-1} title={texts.title} titleId="login-title">
      {messageKind === 'info' && notice}
      <form action="/login" method="post" aria-describedby={message ? 'login-message' : undefined}>
        {returnPath && <input type="hidden" name="next" value={returnPath} />}
        <FormField id="nickname" name="nickname" label={texts.nickname} type="text" autoComplete="username" required />
        <FormField id="password" name="password" label={texts.password} type="password" autoComplete="current-password" required />
        {messageKind === 'error' && notice}
        <Button type="submit" variant="primary">{texts.submit}</Button>
      </form>
      <LanguageSwitch />
    </Card>
  );
}
