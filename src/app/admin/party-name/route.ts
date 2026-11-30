import type { NextRequest } from 'next/server';
import { currentAccount, isSameOrigin, redirectAfterPost } from '@/app/auth-http';
import { savePartyName } from '@/server/party-name';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return new Response('Ungültige Anfrage.', { status: 403 });
  const account = await currentAccount();
  if (account === undefined) return new Response('Die Anmeldung ist gerade nicht verfügbar.', { status: 503 });
  if (account === null) return new Response('Bitte melde dich an.', { status: 401 });

  try {
    const form = await request.formData().catch(() => null);
    const result = await savePartyName(account, form?.get('partyName'));
    if (result === 'forbidden') return new Response('Du hast keinen Zugriff auf die Verwaltung.', { status: 403 });
    return redirectAfterPost(`/admin?party=${result}#party-settings`);
  } catch (error) {
    console.error('Could not save the LAN party name:', error);
    return redirectAfterPost('/admin?party=failed#party-settings');
  }
}
