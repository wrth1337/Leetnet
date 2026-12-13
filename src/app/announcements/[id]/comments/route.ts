import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { maximumCommentLength } from '@/domain/comments';
import type { Texts } from '@/domain/i18n/texts';
import { addComment } from '@/server/comments';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const options = {
    feature: 'announcements' as const,
    log: 'Could not save a comment:',
    failed: (texts: Texts) => texts.content.comments.server.saveFailed,
    back: `/announcements/${encodeURIComponent(id)}`,
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const result = await addComment(account, id, form?.get('body'));
    if (result === 'not-found') return failure(404, texts.content.announcements.server.notFound);
    if (result === 'withdrawn') return failure(409, texts.content.comments.server.withdrawn);
    if (result === 'invalid') return failure(422, texts.content.comments.server.invalid(maximumCommentLength));
    if (result === 'rate-limited') return failure(429, texts.content.comments.server.rateLimited, 'rate-limited');
    return answer(result);
  });
}
