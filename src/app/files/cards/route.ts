import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { fileCardsPerRequest } from '@/domain/file-links';
import { loadFileCards } from '@/server/files/cards';

// The cards of the files linked in a chat: /files/cards?id=1&id=2.
export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { log: 'Could not load file cards:', failed: 'Die Anfrage ist fehlgeschlagen.' },
    async (account) => {
      const ids = request.nextUrl.searchParams.getAll('id');
      if (ids.length > fileCardsPerRequest) return failure(400, 'Ungültige Anfrage.');
      return answer({ cards: await loadFileCards(account, ids) });
    });
}
