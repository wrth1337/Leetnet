import type { NextRequest } from 'next/server';
import { isSameOrigin, loginLocation, redirectAfterPost, setSessionCookie } from '@/app/auth-http';
import { signIn } from '@/server/accounts/sessions';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });

  const form = await request.formData().catch(() => null);
  const nickname = form?.get('nickname');
  const password = form?.get('password');
  if (typeof nickname !== 'string' || !nickname || nickname.includes('\0') ||
      typeof password !== 'string' || !password) {
    return redirectAfterPost(loginLocation('invalid-credentials'));
  }

  try {
    const token = await signIn(nickname, password);
    if (!token) return redirectAfterPost(loginLocation('invalid-credentials'));

    const response = redirectAfterPost('/account');
    setSessionCookie(response, request, token);
    return response;
  } catch (error) {
    console.error('Login failed:', error);
    return redirectAfterPost(loginLocation('unavailable'));
  }
}
