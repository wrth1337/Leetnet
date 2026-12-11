import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { cancelRunningDownload } from '@/server/files/download-admin';

// Breaks off the running download of any account and frees its place.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'files', log: 'Could not cancel a running download:' }, async (account, texts) => {
    const form = await readForm(request);
    if (form?.get('intent') !== 'cancel') return failure(400, texts.common.invalidRequest);
    const result = cancelRunningDownload(account, (await params).id);
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'not-found') return failure(404, texts.adminContent.downloads.server.notRunning);
    return answer({ result });
  });
}
