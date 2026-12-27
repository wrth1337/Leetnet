// The one place that decides in which language a request is answered.
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import type { NextRequest, NextResponse } from 'next/server';
import { currentAccount } from '@/app/auth-http';
import {
  chosenLanguageCookie, isLanguage, languageCookieMaxAge, languageCookieName, legacyLanguageCookieName, resolveLanguage,
  type Language,
} from '@/domain/i18n/languages';
import { textsFor } from '@/domain/i18n/texts';

async function storedCookie() {
  const jar = await cookies();
  return chosenLanguageCookie((name) => jar.get(name)?.value);
}

// For server components and route handlers alike; both can read the cookies and headers of the request.
export const currentLanguage = cache(async (): Promise<Language> => {
  const account = await currentAccount();
  return resolveLanguage({
    account: account?.language,
    cookie: await storedCookie(),
    acceptLanguage: (await headers()).get('accept-language'),
  });
});

// The choice that is actually stored: that of the account, signed out that of the cookie. null: the language shown
// only follows the browser (or, for an account, this device), so choosing it still has to save it.
export async function storedLanguage(): Promise<Language | null> {
  const account = await currentAccount();
  if (account) return account.language;
  const cookie = await storedCookie();
  return isLanguage(cookie) ? cookie : null;
}

// For route handlers that already hold the account of the request: no second look at the session.
export function requestLanguage(request: NextRequest, account?: { language: Language | null } | null): Language {
  return resolveLanguage({
    account: account?.language,
    cookie: chosenLanguageCookie((name) => request.cookies.get(name)?.value),
    acceptLanguage: request.headers.get('accept-language'),
  });
}

export const currentTexts = async () => textsFor(await currentLanguage());

export function setLanguageCookie(response: NextResponse, request: NextRequest, language: Language) {
  response.cookies.set(languageCookieName, language, {
    sameSite: 'lax',
    // No Secure, unlike the session: the choice is no secret, and HTTP could not replace the cookie after HTTPS
    // is switched off.
    path: '/',
    maxAge: languageCookieMaxAge,
  });
  if (request.cookies.has(legacyLanguageCookieName)) response.cookies.delete({ name: legacyLanguageCookieName, path: '/' });
}
