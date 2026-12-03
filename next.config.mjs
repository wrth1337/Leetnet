// No other page may embed LANtern in a frame, and browsers must not guess content types.
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  agentRules: false,
  // Enables forbidden() and app/forbidden.tsx, the "no access" page with status 403.
  experimental: { authInterrupts: true },
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: securityHeaders }],
};

export default nextConfig;
