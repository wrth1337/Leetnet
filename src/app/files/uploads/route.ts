import type { NextRequest } from 'next/server';
import { requestLanguage } from '@/app/language-http';
import { answer, withSignedInAccount } from '@/app/route-http';
import { uploadOptions, uploadRejected } from '@/app/files/upload-http';
import { createUpload, type NewUpload } from '@/server/files/uploads';

export async function POST(request: NextRequest) {
  return withSignedInAccount(request, uploadOptions({ log: 'Could not open an upload:' }), async (account, texts) => {
    const input: unknown = await request.json().catch(() => null);
    const result = await createUpload(account, (typeof input === 'object' && input !== null ? input : {}) as NewUpload);
    if ('rejected' in result) return uploadRejected(requestLanguage(request, account), texts, result, texts.files.server.categoryUnknown);
    return answer(result, 201);
  });
}
