import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { saveTimeZone } from '@/server/time-zone';

export async function POST(request: NextRequest) {
  const options = {
    log: 'Could not save the time zone:',
    failed: (texts: Texts) => texts.admin.settings.saveFailed,
    back: '/admin/settings#time-zone',
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const result = await saveTimeZone(account, form?.get('timeZone'));
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    return redirectAfterPost(`/admin/settings?zone=${result}#time-zone`);
  });
}
