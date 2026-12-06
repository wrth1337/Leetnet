import type { NextRequest } from 'next/server';
import { answer, failure, withSignedInAccount } from '@/app/route-http';
import { uploadOptions, uploadRejected } from '@/app/files/upload-http';
import { appendChunk, cancelUpload, readUpload } from '@/server/files/uploads';

type Context = { params: Promise<{ id: string }> };

// Where an upload stands, to continue it.
export async function GET(request: NextRequest, { params }: Context) {
  return withSignedInAccount(request, uploadOptions('Could not read an upload:'), async (account) => {
    const result = await readUpload(account, (await params).id);
    return 'rejected' in result ? uploadRejected(result) : answer(result);
  });
}

// One chunk: the raw bytes from `Upload-Offset` on.
export async function PATCH(request: NextRequest, { params }: Context) {
  return withSignedInAccount(request, uploadOptions('Could not store a chunk:'), async (account) => {
    // Without a content type the request would pass the proxy, which buffers and caps bodies.
    if (request.headers.get('content-type') !== 'application/octet-stream') {
      return failure(415, 'Abschnitte werden als application/octet-stream gesendet.');
    }
    const header = (name: string) => {
      const value = request.headers.get(name) ?? '';
      return /^\d{1,16}$/.test(value) ? Number(value) : Number.NaN;
    };
    const offset = header('upload-offset');
    if (!Number.isSafeInteger(offset)) return uploadRejected({ rejected: 'invalid' });
    const result = await appendChunk(account, (await params).id, { offset, length: header('content-length'), body: request.body });
    return 'rejected' in result ? uploadRejected(result) : answer(result);
  });
}

export async function DELETE(request: NextRequest, { params }: Context) {
  return withSignedInAccount(request, uploadOptions('Could not cancel an upload:'), async (account) => {
    const result = await cancelUpload(account, (await params).id);
    return 'rejected' in result ? uploadRejected(result) : answer(result);
  });
}
