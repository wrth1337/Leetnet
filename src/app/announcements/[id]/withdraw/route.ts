import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { failure, readForm, withSignedInAccount } from '@/app/route-http';
import { setAnnouncementWithdrawn } from '@/server/announcements';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const options = { feature: 'announcements' as const, log: 'Could not change the announcement state:', back: `/announcements/${encodeURIComponent(id)}` };
  return withSignedInAccount(request, options, async (account, texts) => {
    const state = (await readForm(request))?.get('state');
    if (state !== 'withdraw' && state !== 'restore') return failure(422, texts.common.invalidRequest);
    const result = await setAnnouncementWithdrawn(account, id, state === 'withdraw');
    if (result === 'forbidden') return failure(403, texts.content.announcements.server.withdrawForbidden);
    if (result === 'not-found') return failure(404, texts.content.announcements.server.notFound);
    return redirectAfterPost(`/announcements/${id}?withdrawal=saved`);
  });
}
