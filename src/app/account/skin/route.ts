import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { changeSkin } from '@/server/accounts/settings';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the skin:', failed: (texts: Texts) => texts.account.appearance.skinFailedRetry };
  return withSignedInAccount(request, options, async (account, { account: texts }) => {
    const form = await readForm(request);
    const result = await changeSkin(account.id, form?.get('skin'));
    if (result === 'invalid') return failure(422, texts.appearance.skinUnknown);
    return answer(result);
  });
}
