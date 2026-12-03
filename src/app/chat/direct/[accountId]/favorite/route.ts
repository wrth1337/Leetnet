import type { NextRequest } from 'next/server';
import { answerFavorite } from '@/app/chat/favorite-http';

type Context = { params: Promise<{ accountId: string }> };

const target = async ({ params }: Context) => ({ kind: 'direct', accountId: (await params).accountId }) as const;

export async function PUT(request: NextRequest, context: Context) {
  return answerFavorite(request, await target(context), true);
}

export async function DELETE(request: NextRequest, context: Context) {
  return answerFavorite(request, await target(context), false);
}
