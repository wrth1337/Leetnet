import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { deleteComment } from '@/server/comments';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; commentId: string }> }) {
  const options = { feature: 'announcements' as const, log: 'Could not delete a comment:', failed: (texts: Texts) => texts.content.comments.server.deleteFailed };
  return withSignedInAccount(request, options, async (account, texts) => {
    const { id, commentId } = await params;
    const result = await deleteComment(account, id, commentId);
    if (result === 'forbidden') return failure(403, texts.content.comments.server.deleteForbidden);
    if (result === 'not-found') return failure(404, texts.content.comments.server.gone);
    return answer({ result });
  });
}
