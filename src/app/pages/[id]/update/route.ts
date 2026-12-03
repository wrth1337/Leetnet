import type { NextRequest } from 'next/server';
import { updateContentFromRequest } from '@/app/content-http';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return updateContentFromRequest(request, 'page', (await params).id);
}
