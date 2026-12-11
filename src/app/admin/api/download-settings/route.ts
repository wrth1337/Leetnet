import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { saveDownloadLimits } from '@/server/files/download-admin';

export async function POST(request: NextRequest) {
  const options = {
    feature: 'files' as const,
    log: 'Could not save the download limits:',
    failed: (texts: Texts) => texts.adminContent.downloads.server.saveFailed,
    back: '/admin/files/downloads#download-limits',
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const result = await saveDownloadLimits(account, {
      bandwidthMb: form?.get('bandwidthMb'),
      maxPerAccount: form?.get('maxPerAccount'),
      freeBelowMb: form?.get('freeBelowMb'),
    });
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    return redirectAfterPost(`/admin/files/downloads?limits=${result}#download-limits`);
  });
}
