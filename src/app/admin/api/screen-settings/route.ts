import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { screenParts } from '@/domain/screen';
import { saveScreenSettings } from '@/server/screen-settings';

export async function POST(request: NextRequest) {
  const options = {
    log: 'Could not save the settings of the projector view:',
    failed: (texts: Texts) => texts.admin.screen.saveFailed,
    back: '/admin/screen',
    feature: 'screen' as const,
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const result = await saveScreenSettings(account, {
      shown: screenParts.filter((part) => form?.get(part) === 'on'),
      seconds: form?.get('seconds'),
      pageIds: form?.getAll('pageId') ?? [],
    });
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    return redirectAfterPost(`/admin/screen?screen=${result}`);
  });
}
