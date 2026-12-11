import type { NextRequest } from 'next/server';
import { answer, withSignedInAccount } from '@/app/route-http';
import { checkDownloadSlot } from '@/server/files/download-admin';

// Whether a download of this file would get a place now.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'files', log: 'Could not check for a free download place:' }, async (account) =>
    answer(await checkDownloadSlot(account, (await params).id)));
}
