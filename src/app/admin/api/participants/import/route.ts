import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { importParticipants, previewImport } from '@/server/participant-import';

export async function POST(request: NextRequest) {
  const options = { log: 'Could not import participant accounts:', failed: 'Der Import ist fehlgeschlagen. Es wurde kein Konto angelegt.' };
  return withSignedInAccount(request, options, async (account) => {
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (intent !== 'preview' && intent !== 'create') return failure(400, 'Ungültige Anfrage.');
    const csv = form?.get('csv');
    const result = intent === 'preview'
      ? await previewImport(account, csv)
      : await importParticipants(account, csv, request.signal);
    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result.kind === 'preview') return answer({ plan: result.plan });
    if (result.kind === 'file-error') return failure(422, result.message);
    if (result.kind === 'invalid') {
      return answer({ error: 'Mindestens eine Zeile ist fehlerhaft. Es wurde kein Konto angelegt.', plan: result.plan }, 422);
    }
    return answer({ partyName: result.partyName, accounts: result.accounts }, 201);
  });
}
