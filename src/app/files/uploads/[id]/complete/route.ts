import type { NextRequest } from 'next/server';
import { requestLanguage } from '@/app/language-http';
import { answer, withSignedInAccount } from '@/app/route-http';
import { uploadOptions, uploadRejected } from '@/app/files/upload-http';
import { finishUpload } from '@/server/files/uploads';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, uploadOptions({ log: 'Could not finish an upload:' }), async (account, texts) => {
    const result = await finishUpload(account, (await params).id);
    if ('rejected' in result) return uploadRejected(requestLanguage(request, account), texts, result);
    return answer({ file: { id: result.fileId, url: `/files/${result.fileId}` } }, 201);
  });
}
