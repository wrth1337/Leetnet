import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { maximumSeatLength } from '@/domain/seat';
import { changeSeat } from '@/server/accounts/seat';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the seat:', failed: 'Der Platz konnte nicht gespeichert werden. Versuche es erneut.' };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const result = await changeSeat(account, account.id, form?.get('seat'));
    if (result === 'invalid') return failure(422, `Gib höchstens ${maximumSeatLength} Zeichen ein.`);
    if (result === 'forbidden' || result === 'not-found') return failure(404, 'Dieses Konto gibt es nicht mehr.');
    return answer(result);
  });
}
