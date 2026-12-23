import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { changeShowOnlineStatus } from '@/server/accounts/settings';

// The choice belongs to the account and stays editable while the area is switched off; the switch only stops the display.
export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the online status setting:', failed: (texts: Texts) => texts.account.presence.statusFailedRetry };
  return withSignedInAccount(request, options, async (account, { account: texts }) => {
    const form = await readForm(request);
    const result = await changeShowOnlineStatus(account.id, form?.get('status'));
    if (result === 'invalid') return failure(422, texts.presence.statusInvalid);
    return answer(result);
  });
}
