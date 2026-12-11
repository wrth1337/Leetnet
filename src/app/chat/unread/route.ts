import type { NextRequest } from 'next/server';
import { answer, withSignedInAccount } from '@/app/route-http';
import { chatActor } from '@/server/chat/access';
import { loadUnreadChats } from '@/server/unread';

// The unread counters of the signed-in account, for the chat list and the sidebar.
export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { feature: 'chat', log: 'Could not load the unread counters:', failed: (texts) => texts.common.requestFailed },
    async (account) => answer({ chats: await loadUnreadChats(chatActor(account)) }));
}
