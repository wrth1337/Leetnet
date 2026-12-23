import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { saveLogo } from '@/server/party-logo';

export async function POST(request: NextRequest) {
  const options = {
    log: 'Could not save the LAN party logo:',
    failed: (texts: Texts) => texts.admin.settings.logoSaveFailed,
    back: '/admin/settings#party-logo',
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const result = await saveLogo(account, form?.get('logo'));
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    return redirectAfterPost(`/admin/settings?logo=${result}#party-logo`);
  });
}
