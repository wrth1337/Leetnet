import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { switchFeature } from '@/server/switch-feature';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not switch a feature:', failed: (texts: Texts) => texts.features.switchFailedRetry };
  return withSignedInAccount(request, options, async (account, { features }) => {
    const form = await readForm(request);
    const enabled = form?.get('enabled');
    const result = await switchFeature(account, form?.get('feature'), enabled);
    if (result === 'forbidden') return failure(403, features.noAdminAccess);
    if (result === 'unknown') return failure(400, features.unknown);
    if (result === 'invalid') return failure(400, features.chooseState);
    return answer({ enabled: enabled === 'on' });
  });
}
