'use client';

import { certificateHelpPath } from '@/domain/https';
import { Button, ButtonLink } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { FormField } from '@/ui/components/form';
import { LanguageMenu } from '@/ui/components/language-menu';
import { Notice } from '@/ui/components/notice';
import { useTexts } from '@/ui/i18n/language-provider';
import { useEffect, useRef } from 'react';

// Keeps the typed nickname across a failed sign-in: in this tab only, not in the address.
const nicknameKey = 'leetnet-login-nickname';

export function LoginForm({ message, messageKind = 'error', returnPath, certificateHelp }: {
  message?: string;
  messageKind?: 'error' | 'info';
  returnPath?: string | null;
  certificateHelp?: boolean;
}) {
  const texts = useTexts().login;
  const httpsTexts = useTexts().https;
  const form = useRef<HTMLFormElement>(null);
  const failed = messageKind === 'error' && Boolean(message);
  useEffect(() => {
    const input = form.current?.elements.namedItem('nickname');
    if (failed && input instanceof HTMLInputElement && !input.value) input.value = sessionStorage.getItem(nicknameKey) ?? '';
  }, [failed]);
  const notice = message && <Notice kind={messageKind} id="login-message">{message}</Notice>;
  return (
    <>
      <LanguageMenu />
      <Card className="login-card" id="login" tabIndex={-1} title={texts.title} titleId="login-title">
        {messageKind === 'info' && notice}
        <form ref={form} action="/login" method="post"
          onSubmit={(event) => sessionStorage.setItem(nicknameKey, String(new FormData(event.currentTarget).get('nickname')))}
          aria-describedby={message ? 'login-message' : undefined}>
          {returnPath && <input type="hidden" name="next" value={returnPath} />}
          <FormField id="nickname" name="nickname" label={texts.nickname} type="text" autoComplete="username" required />
          <FormField id="password" name="password" label={texts.password} type="password" autoComplete="current-password" required />
          {messageKind === 'error' && notice}
          <Button type="submit" variant="primary">{texts.submit}</Button>
        </form>
        {certificateHelp && <ButtonLink variant="ghost" href={certificateHelpPath}>{httpsTexts.signInLink}</ButtonLink>}
      </Card>
    </>
  );
}
