// The policy of every page, set per request by src/proxy.ts. Next.js reads the nonce from it and puts it on its
// own scripts, which may load further ones ('strict-dynamic'). Inline styles are not allowed: style attributes in
// server rendered markup would be dropped, and client code has to set them through the CSSOM.
// Development needs eval for React's debugging and injected styles for hot reloading.
export function contentSecurityPolicy(nonce: string, development: boolean) {
  return [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ''}`,
    `style-src 'self'${development ? " 'unsafe-inline'" : ''}`,
    // data: for the dot on the favicon (ui/notifications/tab-signals.ts).
    "img-src 'self' data:",
    "font-src 'self'",
    // Includes the WebSocket of the same origin. No upgrade-insecure-requests: Leetnet runs over HTTP in a LAN.
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
