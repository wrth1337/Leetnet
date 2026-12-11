import type { NextRequest } from 'next/server';
import { answer, withSignedInAccount } from '@/app/route-http';
import { listChatPeople } from '@/server/chat/direct';

// Everyone the person search of "Neuer Chat" offers.
export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { feature: 'chat', log: 'Could not load people:', failed: (texts) => texts.common.requestFailed },
    async (account) => answer({ people: await listChatPeople(account.id) }));
}
