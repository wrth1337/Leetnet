import type { NextRequest } from 'next/server';
import type { Texts } from '@/domain/i18n/texts';
import { answer, withSignedInAccount } from '@/app/route-http';
import { listTournaments } from '@/server/tournaments';

export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { feature: 'tournaments', log: 'Could not load the tournaments:', failed: (texts: Texts) => texts.tournamentsServer.loadFailed },
    async (account) => answer(await listTournaments(account)));
}
