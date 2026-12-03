import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse, type NextRequest } from 'next/server';
import { returnPathHeader } from '@/app/return-path-header';
import { loginLocation } from '@/domain/return-path';
import { isSameOrigin as matchesOrigin } from '@/domain/same-origin';
import { readSession, sessionCookieName } from '@/server/accounts/sessions';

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

export function setSessionCookie(response: NextResponse, request: NextRequest, token: string | null) {
  response.cookies.set(sessionCookieName, token ?? '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: request.nextUrl.protocol === 'https:',
    path: '/',
    maxAge: token === null ? 0 : sessionCookieMaxAge,
  });
}

export const currentAccount = cache(async () => {
  const token = (await cookies()).get(sessionCookieName)?.value;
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
