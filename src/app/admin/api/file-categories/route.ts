import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { createCategory } from '@/server/files/categories';

export async function POST(request: NextRequest) {
  const options = { feature: 'files' as const, log: 'Could not create the category:', failed: 'Die Kategorie konnte nicht angelegt werden. Versuche es erneut.' };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const result = await createCategory(account, form?.get('name'));
    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result === 'invalid') return failure(422, 'Gib einen Kategorienamen mit 1 bis 80 Zeichen ein.');
    if (result === 'duplicate') return failure(409, 'Eine Kategorie mit diesem Namen gibt es bereits.');
    return answer(result, 201);
  });
}
