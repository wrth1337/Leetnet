import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { deleteRoom, renameRoom, setRoomGrant } from '@/server/chat/rooms';

const intents = ['rename', 'grant', 'delete'];

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'chat', log: 'Could not manage the room:' }, async (account, texts) => {
    const messages = texts.adminContent.rooms.server;
    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (typeof intent !== 'string' || !intents.includes(intent)) return failure(400, texts.common.invalidRequest);

    const result = intent === 'rename' ? await renameRoom(account, id, form?.get('name'))
      : intent === 'delete' ? await deleteRoom(account, id)
        : await setRoomGrant(account, id, form?.get('groupId'), form?.get('access'));

    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'not-found') return failure(404, messages.notFound);
    if (result === 'invalid') {
      return failure(422, intent === 'rename' ? messages.invalidName : messages.invalidGrant);
    }
    if (result === 'reserved') return failure(409, messages.reserved);
    if (result === 'duplicate') return failure(409, messages.duplicate);
    if (result === 'system-room') return failure(409, messages.systemRoom);
    if (result === 'admin-group') return failure(409, messages.adminGroup);
    return answer(typeof result === 'string' ? { result } : result);
  });
}
