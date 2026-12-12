// Where the login sends someone back to. Only addresses within this app are accepted (no open redirect).

export type LoginStatus = 'invalid-credentials' | 'required' | 'throttled' | 'unavailable';

const maximumLength = 2048;
// Never resolves, so any value that leaves it points to another site.
const base = 'http://leetnet.invalid';

export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > maximumLength) return null;
  // Exactly one leading slash: browsers read "//host" and "/\host" as another site and drop tabs and line breaks.
  if (!/^\/(?![/\\])/.test(value) || /\p{Cc}/u.test(value)) return null;
  const url = new URL(value, base);
  // The normalized form is what goes into the Location header; dot segments must not produce "//".
  const path = `${url.pathname}${url.search}${url.hash}`;
  return url.origin === base && !path.startsWith('//') ? path : null;
}

export function loginLocation(status: LoginStatus, next?: unknown) {
  const path = safeReturnPath(next);
  return `/?login=${status}${path ? `&next=${encodeURIComponent(path)}` : ''}#login`;
}
