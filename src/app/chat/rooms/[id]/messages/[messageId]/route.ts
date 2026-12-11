import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { chatActor } from '@/server/chat/access';
import { removeRoomMessage } from '@/server/chat/messages';

// Moderation: removes one message of a room. There is no such entry for direct conversations.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string; messageId: string }> }) {
  return withSignedInAccount(request, { feature: 'chat', log: 'Could not remove a chat message:' }, async (account, texts) => {
    const { id, messageId } = await params;
    const result = await removeRoomMessage(chatActor(account), id, messageId);
    if (result === 'forbidden') return failure(403, texts.chat.server.removeForbidden);
    if (result === 'not-found') return failure(404, texts.chat.server.messageGone);
    return answer({ removed: true });
  });
}
