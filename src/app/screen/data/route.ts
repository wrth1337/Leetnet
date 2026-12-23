import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { requestLanguage } from '@/app/language-http';
import { readScreen } from '@/server/screen';

export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { log: 'Could not load the projector view:', feature: 'screen' }, async (account, texts) => {
    const screen = await readScreen(account, requestLanguage(request, account));
    return screen === 'forbidden' ? failure(403, texts.screen.forbidden) : answer(screen);
  });
}
