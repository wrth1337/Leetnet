import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { maximumNicknameLength } from '@/domain/credentials';
import { changeNickname } from '@/server/accounts/settings';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not change the nickname:', failed: 'Der Nickname konnte nicht gespeichert werden. Versuche es erneut.' };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const result = await changeNickname(account.id, form?.get('nickname'));
    if (result === 'locked') return failure(403, 'Der Nickname des eingebauten Admin-Kontos ist fest und kann nicht geändert werden.');
    if (result === 'invalid') return failure(422, `Gib einen Nickname mit 1 bis ${maximumNicknameLength} Zeichen ein.`);
    if (result === 'taken') return failure(409, 'Dieser Nickname ist schon vergeben. Dein bisheriger Nickname gilt weiter.');
    return answer(result);
  });
}
