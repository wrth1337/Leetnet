import type { NextRequest } from 'next/server';
import { answerHistory, readCursor } from '@/app/chat/history-http';
import { withSignedInAccount } from '@/app/route-http';
import { chatActor } from '@/server/chat/access';
import { listMessages } from '@/server/chat/messages';

// History of one room: the newest messages, with `before` those older than that message,
// or with `since` that message and all newer ones.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { log: 'Could not load chat messages:', failed: 'Die Anfrage ist fehlgeschlagen.' }, async (account) => {
    const cursor = readCursor(request.nextUrl.searchParams);
    if (cursor === 'invalid-cursor') return answerHistory(cursor);
    const chat = { kind: 'room', id: (await params).id } as const;
    return answerHistory(await listMessages(chatActor(account), chat, cursor));
  });
}
