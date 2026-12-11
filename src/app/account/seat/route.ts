import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { maximumSeatLength } from '@/domain/seat';
import { changeSeat } from '@/server/accounts/seat';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the seat:', failed: (texts: Texts) => texts.account.profile.seatFailedRetry };
  return withSignedInAccount(request, options, async (account, { account: texts }) => {
    const form = await readForm(request);
    const result = await changeSeat(account, account.id, form?.get('seat'));
    if (result === 'invalid') return failure(422, texts.profile.seatTooLong(maximumSeatLength));
    if (result === 'forbidden' || result === 'not-found') return failure(404, texts.profile.accountGone);
    return answer(result);
  });
}
