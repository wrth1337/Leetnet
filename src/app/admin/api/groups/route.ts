import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { createGroup } from '@/server/group-management';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not create the group:', failed: (texts: Texts) => texts.admin.server.createGroupFailed };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const result = await createGroup(account, form?.get('name'), form?.get('color') ?? undefined);
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'invalid') return failure(422, texts.admin.server.invalidGroupName);
    if (result === 'reserved') return failure(409, texts.admin.server.reservedGroupName);
    if (result === 'invalid-color') return failure(422, texts.admin.server.invalidColor);
    if (result === 'duplicate') return failure(409, texts.admin.server.duplicateGroup);
    return answer(result, 201);
  });
}
