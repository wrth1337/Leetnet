import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { cancelRunningDownload } from '@/server/files/download-admin';

// Breaks off the running download of any account and frees its place.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'files', log: 'Could not cancel a running download:' }, async (account) => {
    const form = await readForm(request);
    if (form?.get('intent') !== 'cancel') return failure(400, 'Ungültige Anfrage.');
    const result = cancelRunningDownload(account, (await params).id);
    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result === 'not-found') return failure(404, 'Dieser Download läuft nicht mehr.');
    return answer({ result });
  });
}
