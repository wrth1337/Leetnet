import type { NextRequest } from 'next/server';
import { requestLanguage } from '@/app/language-http';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { adminDashboardAction, canPerformGlobalAction } from '@/domain/permissions';
import { formatTableTime } from '@/domain/time-format';
import { listAnnouncementsForAdmin } from '@/server/announcements';

// The next page of the announcements of one status in the administration: ?status=active|withdrawn&after=<mark>.
// The announcements stay available there while their area is switched off.
export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { log: 'Could not list the announcements for the admin view:' }, async (account, texts) => {
    if (!canPerformGlobalAction(account, adminDashboardAction)) return failure(403, texts.admin.forbidden);
    const status = request.nextUrl.searchParams.get('status');
    if (status !== 'active' && status !== 'withdrawn') return failure(400, texts.common.invalidRequest);
    const language = requestLanguage(request, account);
    const page = await listAnnouncementsForAdmin(language, status, request.nextUrl.searchParams.get('after'));
    if (page === 'invalid-mark') return failure(400, texts.common.invalidRequest);
    return answer({ rows: page.rows.map((row) => ({ ...row, updatedAt: formatTableTime(language, row.updatedAt) })), next: page.next });
  });
}
