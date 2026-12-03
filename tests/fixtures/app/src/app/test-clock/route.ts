// Test build only: moves the clock of the abuse protection forward.
import type { NextRequest } from 'next/server';
import { advanceRateLimitClock } from '@/server/rate-limiter';

export async function POST(request: NextRequest) {
  const { ms } = await request.json() as { ms: number };
  advanceRateLimitClock(ms);
  return new Response(null, { status: 204 });
}
