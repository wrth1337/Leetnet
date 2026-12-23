import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { failure, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { removeLogo } from '@/server/party-logo';

export async function POST(request: NextRequest) {
  const options = {
    log: 'Could not remove the LAN party logo:',
    failed: (texts: Texts) => texts.admin.settings.logoRemoveFailed,
    back: '/admin/settings#party-logo',
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const result = await removeLogo(account);
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    return redirectAfterPost(`/admin/settings?logo=${result}#party-logo`);
  });
}
