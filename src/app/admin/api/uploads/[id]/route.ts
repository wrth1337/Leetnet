import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { cancelUploadAsAdmin } from '@/server/files/uploads';

// Ends the unfinished upload of any account and frees its partial content.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'files', log: 'Could not cancel the upload of an account:' }, async (account) => {
    const form = await readForm(request);
    if (form?.get('intent') !== 'cancel') return failure(400, 'Ungültige Anfrage.');
    const result = await cancelUploadAsAdmin(account, (await params).id);
    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result === 'not-found') return failure(404, 'Diesen Upload gibt es nicht mehr.');
    return answer({ result });
  });
}
