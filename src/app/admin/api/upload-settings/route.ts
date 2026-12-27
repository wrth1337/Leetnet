import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { saveUploadMaxFileMb } from '@/server/files/upload-admin';

export async function POST(request: NextRequest) {
  const options = {
    feature: 'files' as const,
    log: 'Could not save the upload limit:',
    failed: (texts: Texts) => texts.adminContent.uploads.server.saveFailed,
    back: '/admin/files/uploads#upload-limit',
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const result = await saveUploadMaxFileMb(account, form?.get('maxFileMb'));
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    return redirectAfterPost(`/admin/files/uploads?limit=${result}#upload-limit`);
  });
}
