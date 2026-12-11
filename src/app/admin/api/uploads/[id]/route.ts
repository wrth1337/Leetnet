import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { cancelUploadAsAdmin } from '@/server/files/uploads';

// Ends the unfinished upload of any account and frees its partial content.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'files', log: 'Could not cancel the upload of an account:' }, async (account, texts) => {
    const form = await readForm(request);
    if (form?.get('intent') !== 'cancel') return failure(400, texts.common.invalidRequest);
    const result = await cancelUploadAsAdmin(account, (await params).id);
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'not-found') return failure(404, texts.adminContent.uploads.server.notFound);
    return answer({ result });
  });
}
