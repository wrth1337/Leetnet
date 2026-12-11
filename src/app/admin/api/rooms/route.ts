import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { createRoom } from '@/server/chat/rooms';

export async function POST(request: NextRequest) {
  const options = {
    feature: 'chat' as const,
    log: 'Could not create the room:',
    failed: (texts: Texts) => texts.adminContent.rooms.server.createFailed,
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const messages = texts.adminContent.rooms.server;
    const form = await readForm(request);
    const result = await createRoom(account, form?.get('name'));
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'invalid') return failure(422, messages.invalidName);
    if (result === 'reserved') return failure(409, messages.reserved);
    if (result === 'duplicate') return failure(409, messages.duplicate);
    return answer(result, 201);
  });
}
