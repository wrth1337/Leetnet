import type { NextRequest } from 'next/server';
import { redirectAfterPost, setSessionCookie } from '@/app/auth-http';
import { setLanguageCookie } from '@/app/language-http';
import { rejectForeignOrigin } from '@/app/route-http';
import { chosenLanguageCookie } from '@/domain/i18n/languages';
import { loginLocation, safeReturnPath } from '@/domain/return-path';
import { signIn } from '@/server/accounts/sessions';
import { adoptLanguageAtSignIn } from '@/server/accounts/settings';
import { clientAddressHeader } from '@/server/client-address';

export async function POST(request: NextRequest) {
  const foreign = rejectForeignOrigin(request);
  if (foreign) return foreign;

  const form = await request.formData().catch(() => null);
  const nickname = form?.get('nickname');
  const password = form?.get('password');
  const next = safeReturnPath(form?.get('next'));
  if (typeof nickname !== 'string' || !nickname || nickname.includes('\0') ||
      typeof password !== 'string' || !password) {
    return redirectAfterPost(loginLocation('invalid-credentials', next));
  }

  try {
    const result = await signIn(nickname, password, request.headers.get(clientAddressHeader) ?? '');
    if (result === 'invalid') return redirectAfterPost(loginLocation('invalid-credentials', next));
    if (result === 'throttled') return redirectAfterPost(loginLocation('throttled', next));
    if (result === 'busy') return redirectAfterPost(loginLocation('unavailable', next));

    const response = redirectAfterPost(next ?? '/account');
    setSessionCookie(response, request, result.token);
    // The session exists already; a language that cannot be taken over must not make the sign-in fail.
    const language = await adoptLanguageAtSignIn(result.accountId, chosenLanguageCookie((name) => request.cookies.get(name)?.value))
      .catch((error: unknown) => {
        console.error('Could not take over the language at sign-in:', error);
        return null;
      });
    if (language) setLanguageCookie(response, request, language);
    return response;
  } catch (error) {
    console.error('Login failed:', error);
    return redirectAfterPost(loginLocation('unavailable', next));
  }
}
