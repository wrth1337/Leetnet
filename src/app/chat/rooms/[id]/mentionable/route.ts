import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { chatActor } from '@/server/chat/access';
import { isFeatureEnabled } from '@/server/features';
import { listMentionablePeople } from '@/server/chat/mentionable';

// The people the suggestion list after `@` offers in this room.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withSignedInAccount(request, { feature: 'mentions', log: 'Could not load the people to mention:', failed: (texts) => texts.common.requestFailed },
    async (account, texts) => {
      // The suggestions belong to the chat as well.
      if (!await isFeatureEnabled('chat')) return failure(403, texts.features.offMessage, 'feature-off');
      const people = await listMentionablePeople(chatActor(account), id);
      return people === 'not-found' ? failure(404, texts.chat.unavailable.noAccess) : answer({ people });
    });
}
