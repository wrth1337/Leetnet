import type { NextRequest } from 'next/server';
import { redirectAfterPost, setSessionCookie } from '@/app/auth-http';
import { rejectForeignOrigin } from '@/app/route-http';
import { loginLocation, safeReturnPath } from '@/domain/return-path';
import { signIn } from '@/server/accounts/sessions';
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

    const response = redirectAfterPost(next ?? '/account');
    setSessionCookie(response, request, result.token);
    return response;
  } catch (error) {
    console.error('Login failed:', error);
    return redirectAfterPost(loginLocation('unavailable', next));
  }
}
