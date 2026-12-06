import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { createGroup } from '@/server/group-management';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not create the group:', failed: 'Die Gruppe konnte nicht angelegt werden. Versuche es erneut.' };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const result = await createGroup(account, form?.get('name'), form?.get('color') ?? undefined);
    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result === 'invalid') return failure(422, 'Gib einen Gruppennamen mit 1 bis 80 Zeichen ein.');
    if (result === 'invalid-color') return failure(422, 'Diese Farbe gibt es nicht.');
    if (result === 'duplicate') return failure(409, 'Eine Gruppe mit diesem Namen gibt es bereits.');
    return answer(result, 201);
  });
}
