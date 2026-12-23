import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { isFeatureEnabled } from '@/server/features';
import { readPollView } from '@/server/polls';

// The poll of an announcement as the signed-in account sees it: counts only after the own vote or the end.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withSignedInAccount(request, { feature: 'polls', log: 'Could not load the poll:', failed: (texts) => texts.common.requestFailed }, async (account, texts) => {
    // A poll belongs to an announcement, so it is out of reach while announcements are switched off.
    if (!await isFeatureEnabled('announcements')) return failure(403, texts.features.offMessage, 'feature-off');
    const poll = await readPollView(account, id);
    return poll ? answer({ poll }) : failure(404, texts.content.server.poll.notFound);
  });
}
