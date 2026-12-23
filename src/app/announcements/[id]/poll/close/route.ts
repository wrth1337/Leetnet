import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { closePoll } from '@/server/announcements';
import { isFeatureEnabled } from '@/server/features';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withSignedInAccount(request, { feature: 'polls', log: 'Could not close the poll:', failed: (texts) => texts.content.server.poll.closeFailed }, async (account, texts) => {
    // A poll belongs to an announcement, so it is out of reach while announcements are switched off.
    if (!await isFeatureEnabled('announcements')) return failure(403, texts.features.offMessage, 'feature-off');
    const result = await closePoll(account, id);
    if (result === 'forbidden') return failure(403, texts.content.server.poll.closeForbidden);
    if (result === 'not-found') return failure(404, texts.content.server.poll.notFound);
    return answer(result);
  });
}
