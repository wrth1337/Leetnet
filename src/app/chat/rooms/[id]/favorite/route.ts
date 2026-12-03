import type { NextRequest } from 'next/server';
import { answerFavorite } from '@/app/chat/favorite-http';

type Context = { params: Promise<{ id: string }> };

const target = async ({ params }: Context) => ({ kind: 'room', id: (await params).id }) as const;

export async function PUT(request: NextRequest, context: Context) {
  return answerFavorite(request, await target(context), true);
}

export async function DELETE(request: NextRequest, context: Context) {
  return answerFavorite(request, await target(context), false);
}
