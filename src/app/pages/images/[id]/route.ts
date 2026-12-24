import { Readable } from 'node:stream';
import type { NextRequest } from 'next/server';
import { failure, withSignedInAccount } from '@/app/route-http';
import { inlineDisposition } from '@/domain/content-disposition';
import { findPageImage, openPageImage } from '@/server/page-images';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const options = { log: 'Could not serve a page image:', feature: 'pages' as const };
  return withSignedInAccount(request, options, async (account, texts) => {
    const notFound = failure(404, texts.content.server.page.notFound);
    const image = await findPageImage(account, (await params).id);
    if (!image) return notFound;
    // The content of an image never changes, so a browser keeps it. `private`: who may see it depends on the account.
    const headers = {
      ETag: `"${image.storageKey}"`,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      // Signing in as someone else in the same browser must not reuse the copy.
      Vary: 'Cookie',
    };
    // Only after the check above: a known tag alone tells nothing.
    if (request.headers.get('if-none-match') === headers.ETag) return new Response(null, { status: 304, headers });
    const content = await openPageImage(image);
    if (!content) return notFound;
    // No Content-Length: Next.js sends a stream in chunks.
    const responseHeaders = {
      ...headers,
      'Content-Type': image.type,
      'Content-Disposition': inlineDisposition(image.name),
    };
    if (request.method === 'HEAD') {
      await content.close();
      return new Response(null, { headers: responseHeaders });
    }
    // The stream closes the file, also when the client goes away.
    return new Response(Readable.toWeb(content.createReadStream()) as ReadableStream, { headers: responseHeaders });
  });
}
