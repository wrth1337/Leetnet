import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { isEntityId } from '@/domain/entity-id';
import { maximumSeatLength } from '@/domain/seat';
import { changeSeat } from '@/server/accounts/seat';
import {
  deleteParticipant,
  disableParticipant,
  enableParticipant,
  resetParticipantPassword,
  updateParticipantNames,
} from '@/server/participants';

const intents = ['names', 'seat', 'password', 'disable', 'enable', 'delete'] as const;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { log: 'Could not manage the participant account:' }, async (account) => {
    const { id } = await params;
    const form = await readForm(request);
    const intent = intents.find((candidate) => candidate === form?.get('intent'));
    if (!isEntityId(id) || intent === undefined) return failure(400, 'Ungültige Anfrage.');

    const result = intent === 'names' ? await updateParticipantNames(account, id, form?.get('firstName'), form?.get('lastName'))
      : intent === 'seat' ? await changeSeat(account, id, form?.get('seat'))
      : intent === 'password' ? await resetParticipantPassword(account, id)
      : intent === 'disable' ? await disableParticipant(account, id)
      : intent === 'enable' ? await enableParticipant(account, id)
      : await deleteParticipant(account, id);

    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result === 'not-found') return failure(404, 'Dieses Konto gibt es nicht oder der Zustand passt nicht mehr. Lade die Seite neu.');
    if (result === 'protected') {
      return failure(409, intent === 'password'
        ? 'Dein eigenes Passwort änderst du unter „Mein Konto“.'
        : 'Das eingebaute Admin-Konto und dein eigenes Konto können weder deaktiviert noch gelöscht werden.');
    }
    if (result === 'has-content') return failure(409, 'Dieses Konto hat eigene Inhalte und kann nur deaktiviert werden.', 'has-content');
    if (result === 'invalid') {
      return failure(422, intent === 'seat'
        ? `Gib höchstens ${maximumSeatLength} Zeichen ein.`
        : 'Gib Vor- und Nachnamen mit jeweils 1 bis 80 Zeichen ein.');
    }
    return answer(typeof result === 'string' ? { result } : result);
  });
}
