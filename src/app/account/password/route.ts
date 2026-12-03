import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { maximumPasswordLength, minimumPasswordLength } from '@/domain/credentials';
import { sessionCookieName } from '@/server/accounts/sessions';
import { changePassword } from '@/server/accounts/settings';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the password:', failed: 'Das Passwort konnte nicht gespeichert werden. Versuche es erneut.' };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const token = request.cookies.get(sessionCookieName)?.value;
    const result = await changePassword(account.id, token, form?.get('currentPassword'), form?.get('newPassword'));
    if (result === 'invalid') {
      return failure(422, `Das neue Passwort braucht ${minimumPasswordLength} bis ${maximumPasswordLength} Zeichen.`);
    }
    if (result === 'wrong-password') return failure(403, 'Das aktuelle Passwort stimmt nicht.');
    return answer({ result });
  });
}
