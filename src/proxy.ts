import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy } from '@/app/content-security-policy';
import { returnPathHeader } from '@/app/return-path-header';

// Tells server components which address was requested, so that the login can lead back to it.
// A layout does not know its path otherwise. Requests it sees get the value replaced; a client that skips
// the proxy (see matcher) only steers its own redirect, and requireAccount() accepts local paths alone.
//
// Also sets the Content-Security-Policy with a new nonce. Next.js takes the nonce for its scripts from the request
// header, which replaces whatever the client sent. Requests that skip the proxy keep the policy of next.config.mjs,
// which allows no scripts at all.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(returnPathHeader, `${request.nextUrl.pathname}${request.nextUrl.search}`);
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === 'development');
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

// Only requests without a body: Next.js would buffer (and cap) the body of a request that passes the proxy.
export const config = {
  matcher: [{ source: '/((?!_next/|fonts/|third-party/|favicon).*)', missing: [{ type: 'header', key: 'content-type' }] }],
};
