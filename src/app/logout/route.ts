import type { NextRequest } from 'next/server';
import { isSameOrigin, redirectAfterPost, setSessionCookie } from '@/app/auth-http';
import { revokeSession, sessionCookieName } from '@/server/accounts/sessions';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });

  try {
    await revokeSession(request.cookies.get(sessionCookieName)?.value);
  } catch (error) {
    console.error('Logout failed:', error);
    return redirectAfterPost('/account?logout=failed');
  }

  const response = redirectAfterPost('/#login');
  setSessionCookie(response, request, null);
  return response;
}
