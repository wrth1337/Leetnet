import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { savePageImage, type PageImageRejection } from '@/server/page-images';

// Adds an image to the page named by `?page=`, or without it to a page that is still being written.
export async function POST(request: NextRequest) {
  const options = {
    log: 'Could not save the page image:',
    failed: (texts: Texts) => texts.content.server.image.failed,
    feature: 'pages' as const,
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const messages = texts.content.server;
    const pageId = request.nextUrl.searchParams.get('page');
    const result = await savePageImage(account, pageId, async () => (await readForm(request))?.get('image'));
    if (typeof result === 'object') return answer(result, 201);
    const failures: Record<PageImageRejection, [number, string]> = {
      forbidden: [403, pageId === null ? messages.page.createForbidden : messages.page.updateForbidden],
      'not-found': [404, messages.page.notFound],
      invalid: [422, messages.image.invalid],
      unsupported: [422, messages.image.unsupported],
      'too-large': [413, messages.image.tooLarge],
      'storage-full': [507, messages.image.storageFull],
    };
    const [status, message] = failures[result];
    return failure(status, message, result);
  });
}
