import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { isFeatureEnabled } from '@/server/features';
import { castVote } from '@/server/polls';

// Sets the vote of the signed-in account to the answers in the field `option`. Voting again changes the vote.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withSignedInAccount(request, { feature: 'polls', log: 'Could not save the vote:', failed: (texts) => texts.content.server.poll.voteFailed }, async (account, texts) => {
    if (!await isFeatureEnabled('announcements')) return failure(403, texts.features.offMessage, 'feature-off');
    const form = await readForm(request);
    const result = await castVote(account, id, form?.getAll('option') ?? []);
    if (result === 'not-found') return failure(404, texts.content.server.poll.notFound);
    if (result === 'ended') return failure(409, texts.content.server.poll.voteEnded, 'poll-ended');
    if (result === 'invalid') return failure(422, texts.content.server.poll.voteInvalid);
    return answer({ poll: result });
  });
}
