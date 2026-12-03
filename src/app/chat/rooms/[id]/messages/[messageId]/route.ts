import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { chatActor } from '@/server/chat/access';
import { removeRoomMessage } from '@/server/chat/messages';

// Moderation: removes one message of a room. There is no such entry for direct conversations.
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string; messageId: string }> }) {
  return withSignedInAccount(request, { log: 'Could not remove a chat message:' }, async (account) => {
    const { id, messageId } = await params;
    const result = await removeRoomMessage(chatActor(account), id, messageId);
    if (result === 'forbidden') return failure(403, 'Nur Admins dürfen Nachrichten löschen.');
    if (result === 'not-found') return failure(404, 'Diese Nachricht gibt es nicht (mehr).');
    return answer({ removed: true });
  });
}
