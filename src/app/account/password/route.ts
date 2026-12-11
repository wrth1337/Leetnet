import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { maximumPasswordLength, minimumPasswordLength } from '@/domain/credentials';
import type { Texts } from '@/domain/i18n/texts';
import { sessionCookieName } from '@/server/accounts/sessions';
import { changePassword } from '@/server/accounts/settings';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the password:', failed: (texts: Texts) => texts.account.security.failedRetry };
  return withSignedInAccount(request, options, async (account, { account: texts }) => {
    const form = await readForm(request);
    const token = request.cookies.get(sessionCookieName)?.value;
    const result = await changePassword(account.id, token, form?.get('currentPassword'), form?.get('newPassword'));
    if (result === 'invalid') return failure(422, texts.security.invalid(minimumPasswordLength, maximumPasswordLength));
    if (result === 'wrong-password') return failure(403, texts.security.wrongPassword);
    return answer({ result });
  });
}
