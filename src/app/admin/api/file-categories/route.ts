import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { createCategory } from '@/server/files/categories';

export async function POST(request: NextRequest) {
  const options = {
    feature: 'files' as const,
    log: 'Could not create the category:',
    failed: (texts: Texts) => texts.adminContent.categories.server.createFailed,
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const messages = texts.adminContent.categories.server;
    const form = await readForm(request);
    const result = await createCategory(account, form?.get('name'));
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'invalid') return failure(422, messages.invalidName);
    if (result === 'duplicate') return failure(409, messages.duplicate);
    return answer(result, 201);
  });
}
