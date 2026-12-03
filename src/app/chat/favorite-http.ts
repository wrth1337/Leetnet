// PUT marks a chat as favorite of the signed-in account, DELETE removes the mark.
import type { NextRequest } from 'next/server';
import { noSuchChat } from '@/app/chat/history-http';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import type { ChatTargetRef } from '@/domain/chat-targets';
import { chatActor } from '@/server/chat/access';
import { setFavorite } from '@/server/chat/favorites';

export async function answerFavorite(request: NextRequest, target: ChatTargetRef, favorite: boolean) {
  return withSignedInAccount(request, { log: 'Could not save the favorite:' }, async (account) => {
    const result = await setFavorite(chatActor(account), target, favorite);
    if (result === 'not-found') return failure(404, noSuchChat);
    return answer({ favorite });
  });
}
