import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { createParticipant } from '@/server/participants';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not create the participant account:', failed: (texts: Texts) => texts.admin.server.createFailed };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const result = await createParticipant(account, form?.get('firstName'), form?.get('lastName'));
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'invalid') return failure(422, texts.admin.server.invalidNames);
    return answer(result, 201);
  });
}
