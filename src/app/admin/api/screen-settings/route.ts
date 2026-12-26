import type { NextRequest } from 'next/server';
import { answer, failure, readForm, versionConflict, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { screenParts } from '@/domain/screen';
import { saveScreenSettings } from '@/server/screen-settings';

export async function POST(request: NextRequest) {
  const options = {
    log: 'Could not save the settings of the projector view:',
    failed: (texts: Texts) => texts.admin.screen.saveFailed,
    feature: 'screen' as const,
  };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const result = await saveScreenSettings(account, form?.get('version'), {
      shown: screenParts.filter((part) => form?.get(part) === 'on'),
      seconds: form?.get('seconds'),
      pageIds: form?.getAll('pageId') ?? [],
    });
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'invalid') return failure(422, texts.admin.screen.invalid);
    if (result === 'version-missing') return failure(422, texts.admin.screen.versionMissing);
    if ('outdated' in result) return versionConflict(texts.admin.screen.versionConflict, result.outdated);
    return answer({ result: 'saved', version: result.saved });
  });
}
