import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { answer, failure, readForm, withSignedInAccount, type SessionAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { deleteAnnouncement, setAnnouncementWithdrawn } from '@/server/announcements';

// Two entries on one address: withdrawing and restoring are plain forms that redirect back to the list,
// deleting is the confirmed dialog action and answers with JSON. The admin view is admin-only for all of them,
// even though the announcement right alone may withdraw through the announcement's own page.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const options = { feature: 'announcements' as const, log: 'Could not change the announcement:', back: '/admin/announcements#admin-announcements-active' };
  return withSignedInAccount(request, options, async (account, texts) => {
    const messages = texts.adminContent.announcements.server;
    if (!canPerformGlobalAction(account, adminDashboardAction)) return failure(403, texts.admin.forbidden);

    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (intent === 'delete') return deleteFromRequest(account, id, texts);
    if (intent !== 'withdraw' && intent !== 'restore') return failure(422, texts.common.invalidRequest);

    const result = await setAnnouncementWithdrawn(account, id, intent === 'withdraw');
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'not-found') return failure(404, messages.notFound);
    return redirectAfterPost('/admin/announcements?change=saved#admin-announcements-active');
  });
}

async function deleteFromRequest(account: SessionAccount, id: string, texts: Texts) {
  const result = await deleteAnnouncement(account, id);
  if (result === 'forbidden') return failure(403, texts.admin.forbidden);
  if (result === 'not-found') return failure(404, texts.adminContent.announcements.server.gone);
  return answer({ result });
}
