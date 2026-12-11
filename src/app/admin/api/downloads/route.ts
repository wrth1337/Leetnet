import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { listRunningDownloads } from '@/server/files/download-admin';

export async function GET(request: NextRequest) {
  return withSignedInAccount(request, { log: 'Could not list the running downloads:' }, async (account, texts) => {
    const downloads = listRunningDownloads(account);
    if (downloads === 'forbidden') return failure(403, texts.admin.forbidden);
    return answer({ downloads });
  });
}
