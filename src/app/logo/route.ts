import { runInRequestScope } from '@/server/request-scope';
import { defaultIcon, readLogo } from '@/server/party-logo';

// Public, because the sign-in page has a tab too. The address carries the version (?v=), so every
// version can be kept for good; a removal changes the version as well.
const cacheForever = 'public, max-age=31536000, immutable';

export const GET = () => runInRequestScope(async () => {
  try {
    const logo = await readLogo();
    const headers = { 'Cache-Control': cacheForever, 'X-Content-Type-Options': 'nosniff' };
    if (logo) return new Response(new Uint8Array(logo.bytes), { headers: { ...headers, 'Content-Type': logo.type } });
    return new Response(defaultIcon, { headers: { ...headers, 'Content-Type': 'image/svg+xml' } });
  } catch (error) {
    console.error('Could not load the LAN party logo:', error);
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
});
