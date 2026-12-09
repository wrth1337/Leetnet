import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { changeNotificationSound } from '@/server/accounts/settings';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the notification sound:', failed: 'Die Ton-Einstellung konnte nicht gespeichert werden. Versuche es erneut.' };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const result = await changeNotificationSound(account.id, form?.get('sound'));
    if (result === 'invalid') return failure(422, 'Wähle „an“ oder „aus“.');
    return answer(result);
  });
}
