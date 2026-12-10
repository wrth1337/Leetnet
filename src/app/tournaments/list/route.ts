import type { NextRequest } from 'next/server';
import { answer, withSignedInAccount } from '@/app/route-http';
import { listTournaments } from '@/server/tournaments';

export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { feature: 'tournaments', log: 'Could not load the tournaments:', failed: 'Die Anfrage ist fehlgeschlagen.' },
    async (account) => answer(await listTournaments(account)));
}
