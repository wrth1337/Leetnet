import type { NextRequest } from 'next/server';
import { answerHistory, readCursor } from '@/app/chat/history-http';
import { withSignedInAccount } from '@/app/route-http';
import { chatActor } from '@/server/chat/access';
import { listDirectMessages } from '@/server/chat/messages';

// History of the own conversation with one person; there is no way to name anyone else's conversation.
export async function GET(request: NextRequest, { params }: { params: Promise<{ accountId: string }> }) {
  return withSignedInAccount(request, { log: 'Could not load chat messages:', failed: 'Die Anfrage ist fehlgeschlagen.' }, async (account) => {
    const cursor = readCursor(request.nextUrl.searchParams);
    if (cursor === 'invalid-cursor') return answerHistory(cursor);
    return answerHistory(await listDirectMessages(chatActor(account), (await params).accountId, cursor));
  });
}
