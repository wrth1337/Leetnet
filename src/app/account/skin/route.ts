import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { changeSkin } from '@/server/accounts/settings';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the skin:', failed: 'Der Skin konnte nicht gespeichert werden. Versuche es erneut.' };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const result = await changeSkin(account.id, form?.get('skin'));
    if (result === 'invalid') return failure(422, 'Diesen Skin gibt es nicht.');
    return answer(result);
  });
}
