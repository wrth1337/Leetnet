import type { NextRequest } from 'next/server';
import { answer, withSignedInAccount } from '@/app/route-http';
import { tournamentFailure } from '@/app/tournaments/tournaments-http';
import { readTournament } from '@/server/tournaments';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'tournaments', log: 'Could not load the tournament:', failed: 'Die Anfrage ist fehlgeschlagen.' },
    async (account) => {
      const data = await readTournament(account, (await params).id);
      return data ? answer(data) : tournamentFailure('not-found');
    });
}
