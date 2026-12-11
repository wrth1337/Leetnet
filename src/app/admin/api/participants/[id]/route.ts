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
  return withSignedInAccount(request, { log: 'Could not manage the participant account:' }, async (account, texts) => {
    const { id } = await params;
    const form = await readForm(request);
    const intent = intents.find((candidate) => candidate === form?.get('intent'));
    if (!isEntityId(id) || intent === undefined) return failure(400, texts.common.invalidRequest);

    const result = intent === 'names' ? await updateParticipantNames(account, id, form?.get('firstName'), form?.get('lastName'))
      : intent === 'seat' ? await changeSeat(account, id, form?.get('seat'))
      : intent === 'password' ? await resetParticipantPassword(account, id)
      : intent === 'disable' ? await disableParticipant(account, id)
      : intent === 'enable' ? await enableParticipant(account, id)
      : await deleteParticipant(account, id);

    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'not-found') return failure(404, texts.admin.server.notFoundAccount);
    if (result === 'protected') {
      return failure(409, intent === 'password'
        ? texts.admin.server.ownPassword
        : texts.admin.server.protectedAccount);
    }
    if (result === 'has-content') return failure(409, texts.admin.server.hasContent, 'has-content');
    if (result === 'invalid') {
      return failure(422, intent === 'seat'
        ? texts.admin.server.seatTooLong(maximumSeatLength)
        : texts.admin.server.invalidNames);
    }
    return answer(typeof result === 'string' ? { result } : result);
  });
}
