import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { readLogFilter } from '@/domain/admin-log';
import { readAdminLog } from '@/server/admin-log';

// Not under /admin/api/: the log answers 404 to everybody but admins, like its page.
export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { log: 'Could not read the log of administrative actions:' }, async (account, texts) => {
    const log = await readAdminLog(account, readLogFilter(request.nextUrl.searchParams));
    return log === 'forbidden' ? failure(404, texts.common.invalidRequest) : answer(log);
  });
}
