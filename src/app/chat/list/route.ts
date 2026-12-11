import type { NextRequest } from 'next/server';
import { requestLanguage } from '@/app/language-http';
import { answer, withSignedInAccount } from '@/app/route-http';
import { chatActor } from '@/server/chat/access';
import { listChats } from '@/server/chat/list';

// The readable rooms and own 1:1 conversations, for the chat list.
export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { feature: 'chat', log: 'Could not load the chat list:', failed: (texts) => texts.common.requestFailed },
    async (account) => answer({ chats: await listChats(chatActor(account), requestLanguage(request, account)) }));
}
