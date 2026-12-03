import { NextResponse, type NextRequest } from 'next/server';
import { returnPathHeader } from '@/app/return-path-header';

// Tells server components which address was requested, so that the login can lead back to it.
// A layout does not know its path otherwise. Requests it sees get the value replaced; a client that skips
// the proxy (see matcher) only steers its own redirect, and requireAccount() accepts local paths alone.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(returnPathHeader, `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.next({ request: { headers } });
}

// Only requests without a body: Next.js would buffer (and cap) the body of a request that passes the proxy.
export const config = {
  matcher: [{ source: '/((?!_next/|fonts/|third-party/|favicon).*)', missing: [{ type: 'header', key: 'content-type' }] }],
};
