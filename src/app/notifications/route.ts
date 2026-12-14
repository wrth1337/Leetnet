import type { NextRequest } from 'next/server';
import { answer, withSignedInAccount } from '@/app/route-http';
import type { NotificationFeed } from '@/domain/notifications';
import { chatActor } from '@/server/chat/access';
import { loadNotifications } from '@/server/notifications';

// The bell of the signed-in account: "New" and "Earlier", and whether new ones make a sound.
export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { part: 'notifications', log: 'Could not load the notifications:', failed: (texts) => texts.common.requestFailed },
    async (account) => answer({
      ...await loadNotifications(chatActor(account)), sound: account.notificationSound,
    } satisfies NotificationFeed));
}
