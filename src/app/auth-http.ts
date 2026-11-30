import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse, type NextRequest } from 'next/server';
import { readSession, sessionCookieName, sessionMaxAge } from '@/server/accounts/sessions';

type LoginStatus = 'invalid-credentials' | 'required' | 'unavailable';

export function loginLocation(status: LoginStatus) {
  return `/?login=${status}#login`;
}

export function isSameOrigin(request: NextRequest) {
  const host = request.headers.get('host');
  return host !== null && request.headers.get('origin') === `${request.nextUrl.protocol}//${host}`;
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
    maxAge: token === null ? 0 : sessionMaxAge,
  });
}

export async function currentAccount() {
  const token = (await cookies()).get(sessionCookieName)?.value;
  return readSession(token).catch((error: unknown) => {
    console.error('Could not load the session:', error);
    return undefined;
  });
}

export async function requireAccount() {
  const account = await currentAccount();
  if (account === undefined) redirect(loginLocation('unavailable'));
  if (account === null) redirect(loginLocation('required'));
  return account;
}
