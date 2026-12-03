import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { failure, readForm, withSignedInAccount } from '@/app/route-http';
import { savePartyName } from '@/server/party-name';

export async function POST(request: NextRequest) {
  const options = {
    log: 'Could not save the LAN party name:',
    failed: 'Der LAN-Name konnte nicht gespeichert werden. Versuche es erneut.',
    back: '/admin/settings#party-settings',
  };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const result = await savePartyName(account, form?.get('partyName'));
    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    return redirectAfterPost(`/admin/settings?party=${result}#party-settings`);
  });
}
