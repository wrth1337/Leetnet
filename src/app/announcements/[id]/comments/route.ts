import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { maximumCommentLength } from '@/domain/comments';
import { addComment } from '@/server/comments';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const options = {
    feature: 'announcements' as const,
    log: 'Could not save a comment:',
    failed: 'Der Kommentar konnte nicht gespeichert werden. Versuche es erneut.',
    back: `/announcements/${encodeURIComponent(id)}`,
  };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const result = await addComment(account, id, form?.get('body'));
    if (result === 'not-found') return failure(404, 'Die Ankündigung existiert nicht.');
    if (result === 'withdrawn') return failure(409, 'Die Ankündigung wurde zurückgenommen und nimmt keine Kommentare mehr an.');
    if (result === 'invalid') return failure(422, `Gib einen Kommentar mit 1 bis ${maximumCommentLength} Zeichen ein.`);
    return answer(result);
  });
}
