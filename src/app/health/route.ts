import { getDatabasePool } from '@/server/database';

// Public and without a session: the health check of the Compose service asks here (docs/operations.md).
export const dynamic = 'force-dynamic';

export async function GET() {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    await getDatabasePool().query('SELECT 1');
    return new Response('ok\n', { headers });
  } catch (error) {
    console.error('Health check: the database is not reachable:', error instanceof Error ? error.message : error);
    return new Response('database unreachable\n', { status: 503, headers });
  }
}
