import type { NextRequest } from 'next/server';
import { redirectAfterPost } from '@/app/auth-http';
import { failure, readForm, withSignedInAccount } from '@/app/route-http';
import { saveDownloadLimits } from '@/server/files/download-admin';

export async function POST(request: NextRequest) {
  const options = {
    feature: 'files' as const,
    log: 'Could not save the download limits:',
    failed: 'Die Einstellungen konnten nicht gespeichert werden. Versuche es erneut.',
    back: '/admin/files/downloads#download-limits',
  };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const result = await saveDownloadLimits(account, {
      bandwidthMb: form?.get('bandwidthMb'),
      maxPerAccount: form?.get('maxPerAccount'),
      freeBelowMb: form?.get('freeBelowMb'),
    });
    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    return redirectAfterPost(`/admin/files/downloads?limits=${result}#download-limits`);
  });
}
