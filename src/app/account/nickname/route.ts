import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { maximumNicknameLength } from '@/domain/credentials';
import type { Texts } from '@/domain/i18n/texts';
import { changeNickname } from '@/server/accounts/settings';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the nickname:', failed: (texts: Texts) => texts.account.profile.nicknameFailedRetry };
  return withSignedInAccount(request, options, async (account, { account: texts }) => {
    const form = await readForm(request);
    const result = await changeNickname(account.id, form?.get('nickname'));
    if (result === 'locked') return failure(403, texts.profile.nicknameLocked);
    if (result === 'invalid') return failure(422, texts.profile.nicknameInvalid(maximumNicknameLength));
    if (result === 'taken') return failure(409, texts.profile.nicknameTaken);
    if (result === 'confusable') return failure(409, texts.profile.nicknameConfusable);
    return answer(result);
  });
}
