// Marks content as read: an entry of the bell when it is opened, all shown new ones for "Mark all as read",
// and the messages a conversation has been scrolled to.
import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { readEntryRefs } from '@/domain/notifications';
import { chatActor } from '@/server/chat/access';
import { markNotificationsRead } from '@/server/notifications';

export async function POST(request: NextRequest) {
  return withSignedInAccount(request, { part: 'notifications', log: 'Could not mark notifications as read:' }, async (account, texts) => {
    const body = await request.json().catch(() => null) as { entries?: unknown } | null;
    const entries = readEntryRefs(body?.entries);
    if (!entries) return failure(400, texts.common.invalidRequest);
    await markNotificationsRead(chatActor(account), entries);
    return answer({});
  });
}
