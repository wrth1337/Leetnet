import process from 'node:process';
import packageJson from './package.json' with { type: 'json' };

// No other page may embed Leetnet in a frame, and browsers must not guess content types. Pages get their
// Content-Security-Policy with a nonce from src/proxy.ts, which replaces this one. Whatever skips the proxy may
// not run or load anything.
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
];

// Fonts change only with a release, so browsers keep them for a month. Build files under
// /_next/static are already immutable. Downloads of uploaded files are not served from here and stay uncached.
const staticFileHeaders = [{ key: 'Cache-Control', value: 'public, max-age=2592000' }];

/** @type {import('next').NextConfig} */
const nextConfig = {
  agentRules: false,
  // Enables forbidden() and app/forbidden.tsx, the "no access" page with status 403.
  experimental: { authInterrupts: true },
  poweredByHeader: false,
  // Only the test runner sets this: `npm run check` has checked the types already. Route types are still checked by
  // every other build and, without the variable, in CI.
  typescript: { ignoreBuildErrors: process.env.LEETNET_TEST_BUILD === '1' },
  // Shown below the user menu. A release build passes its own version (scripts/release.sh).
  env: { NEXT_PUBLIC_APP_VERSION: process.env.LEETNET_VERSION || packageJson.version },
  headers: async () => [
    { source: '/:path*', headers: securityHeaders },
    { source: '/fonts/:path*', headers: staticFileHeaders },
  ],
};

export default nextConfig;
