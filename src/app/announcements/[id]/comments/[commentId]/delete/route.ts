import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { deleteComment } from '@/server/comments';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; commentId: string }> }) {
  const options = { feature: 'announcements' as const, log: 'Could not delete a comment:', failed: 'Der Kommentar konnte nicht gelöscht werden. Versuche es erneut.' };
  return withSignedInAccount(request, options, async (account) => {
    const { id, commentId } = await params;
    const result = await deleteComment(account, id, commentId);
    if (result === 'forbidden') return failure(403, 'Du darfst diesen Kommentar nicht löschen.');
    if (result === 'not-found') return failure(404, 'Diesen Kommentar gibt es nicht mehr. Lade die Seite neu.');
    return answer({ result });
  });
}
