import type { NextRequest } from 'next/server';
import { requestLanguage } from '@/app/language-http';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { importParticipants, previewImport } from '@/server/participant-import';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not import participant accounts:', failed: (texts: Texts) => texts.admin.import.importFailedNothing };
  return withSignedInAccount(request, options, async (account, texts) => {
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (intent !== 'preview' && intent !== 'create') return failure(400, texts.common.invalidRequest);
    const csv = form?.get('csv');
    const language = requestLanguage(request, account);
    const result = intent === 'preview'
      ? await previewImport(language, account, csv)
      : await importParticipants(language, account, csv, request.signal);
    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result.kind === 'preview') return answer({ plan: result.plan });
    if (result.kind === 'file-error') return failure(422, result.message);
    if (result.kind === 'invalid') {
      return answer({ error: texts.admin.import.faultyRows, plan: result.plan }, 422);
    }
    return answer({ partyName: result.partyName, accounts: result.accounts }, 201);
  });
}
