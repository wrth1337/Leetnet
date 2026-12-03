import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { createParticipant } from '@/server/participants';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not create the participant account:', failed: 'Das Konto konnte nicht angelegt werden. Versuche es erneut.' };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const result = await createParticipant(account, form?.get('firstName'), form?.get('lastName'));
    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result === 'invalid') return failure(422, 'Gib Vor- und Nachnamen mit jeweils 1 bis 80 Zeichen ein.');
    return answer(result, 201);
  });
}
