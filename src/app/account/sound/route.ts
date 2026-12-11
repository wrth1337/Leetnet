import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { changeNotificationSound } from '@/server/accounts/settings';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the notification sound:', failed: (texts: Texts) => texts.account.notifications.soundFailedRetry };
  return withSignedInAccount(request, options, async (account, { account: texts }) => {
    const form = await readForm(request);
    const result = await changeNotificationSound(account.id, form?.get('sound'));
    if (result === 'invalid') return failure(422, texts.notifications.soundInvalid);
    return answer(result);
  });
}
