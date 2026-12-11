import type { NextRequest } from 'next/server';
import { requestLanguage } from '@/app/language-http';
import { answer, readForm, withSignedInAccount } from '@/app/route-http';
import { tournamentFailure, tournamentFields } from '@/app/tournaments/tournaments-http';
import { createTournament } from '@/server/tournaments';

export async function POST(request: NextRequest) {
  return withSignedInAccount(request, { feature: 'tournaments', log: 'Could not create the tournament:' }, async (account, texts) => {
    const result = await createTournament(account, tournamentFields(await readForm(request)));
    if (typeof result === 'object' && 'id' in result) return answer(result, 201);
    return tournamentFailure(result, texts, requestLanguage(request, account));
  });
}
