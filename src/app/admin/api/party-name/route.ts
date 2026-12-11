import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { savePartyName } from '@/server/party-name';

export async function POST(request: NextRequest) {
  const options = {
    log: 'Could not save the LAN party name:',
    failed: (texts: Texts) => texts.admin.settings.saveFailed,
    back: '/admin/settings#party-settings',
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const result = await savePartyName(account, form?.get('partyName'));
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    return redirectAfterPost(`/admin/settings?party=${result}#party-settings`);
  });
}
