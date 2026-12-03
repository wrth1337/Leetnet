// Test build only: publishes to a room the way use cases do after their commit.
import type { NextRequest } from 'next/server';
import { publishToRoom } from '@/server/realtime/hub';

export async function POST(request: NextRequest) {
  const { id, text } = await request.json() as { id: string; text: string };
  publishToRoom(id, 'test:message', text);
  return new Response(null, { status: 204 });
}
