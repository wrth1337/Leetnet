import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse, type NextRequest } from 'next/server';
import { returnPathHeader } from '@/app/return-path-header';
import { loginLocation } from '@/domain/return-path';
import { isSameOrigin as matchesOrigin } from '@/domain/same-origin';
import { readSession, secureSessionCookieName, sessionCookieName, sessionToken } from '@/server/accounts/sessions';

// The cookie only carries the token, PostgreSQL decides when the session ends. It outlives every sliding
// expiry, because server components cannot set a cookie anew. 400 days is the most browsers keep.
const sessionCookieMaxAge = 400 * 24 * 60 * 60;

export function isSameOrigin(request: NextRequest) {
  return matchesOrigin(request.headers.get('origin'), request.nextUrl.protocol, request.headers.get('host'));
}

export function redirectAfterPost(location: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: location, 'Cache-Control': 'no-store' },
  });
}

export const requestSessionToken = (request: NextRequest) => sessionToken((name) => request.cookies.get(name)?.value);

// null signs out, which removes the cookie of either protocol (that of HTTPS can only be removed over HTTPS).
export function setSessionCookie(response: NextResponse, request: NextRequest, token: string | null) {
  const secure = request.nextUrl.protocol === 'https:';
  const set = (name: string, value: string, maxAge: number) =>
    response.cookies.set(name, value, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge });
  if (token === null) {
    set(sessionCookieName, '', 0);
    if (secure) set(secureSessionCookieName, '', 0);
    return;
  }
  if (!secure) return void set(sessionCookieName, token, sessionCookieMaxAge);
  set(secureSessionCookieName, token, sessionCookieMaxAge);
  // A cookie from before HTTPS would be sent over plain HTTP too.
  if (request.cookies.has(sessionCookieName)) set(sessionCookieName, '', 0);
}

export const currentAccount = cache(async () => {
  const jar = await cookies();
  const token = sessionToken((name) => jar.get(name)?.value);
  return readSession(token).catch((error: unknown) => {
    console.error('Could not load the session:', error);
    return undefined;
  });
});

export async function requireAccount() {
  const account = await currentAccount();
  if (account) return account;
  const path = (await headers()).get(returnPathHeader);
  redirect(loginLocation(account === undefined ? 'unavailable' : 'required', path));
}
