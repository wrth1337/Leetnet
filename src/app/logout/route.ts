import type { NextRequest } from 'next/server';
import { redirectAfterPost, setSessionCookie } from '@/app/auth-http';
import { rejectForeignOrigin } from '@/app/route-http';
import { revokeSession, sessionCookieName } from '@/server/accounts/sessions';

export async function POST(request: NextRequest) {
  const foreign = rejectForeignOrigin(request);
  if (foreign) return foreign;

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
