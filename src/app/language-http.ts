// The one place that decides in which language a request is answered.
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import type { NextRequest, NextResponse } from 'next/server';
import { currentAccount } from '@/app/auth-http';
import { isLanguage, languageCookieMaxAge, languageCookieName, resolveLanguage, type Language } from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';

// For server components and route handlers alike; both can read the cookies and headers of the request.
export const currentLanguage = cache(async (): Promise<Language> => {
  const account = await currentAccount();
  return resolveLanguage({
    account: account?.language,
    cookie: (await cookies()).get(languageCookieName)?.value,
    acceptLanguage: (await headers()).get('accept-language'),
  });
});

// The choice that is actually stored: that of the account, signed out that of the cookie. null: the language shown
// only follows the browser (or, for an account, this device), so choosing it still has to save it.
export async function storedLanguage(): Promise<Language | null> {
  const account = await currentAccount();
  if (account) return account.language;
  const cookie = (await cookies()).get(languageCookieName)?.value;
  return isLanguage(cookie) ? cookie : null;
}

// For route handlers that already hold the account of the request: no second look at the session.
export function requestLanguage(request: NextRequest, account?: { language: Language | null } | null): Language {
  return resolveLanguage({
    account: account?.language,
    cookie: request.cookies.get(languageCookieName)?.value,
    acceptLanguage: request.headers.get('accept-language'),
  });
}

export const currentTexts = async () => textsFor(await currentLanguage());

export function setLanguageCookie(response: NextResponse, request: NextRequest, language: Language) {
  response.cookies.set(languageCookieName, language, {
    sameSite: 'lax',
    secure: request.nextUrl.protocol === 'https:',
    path: '/',
    maxAge: languageCookieMaxAge,
  });
}
