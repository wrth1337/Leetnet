import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { deleteRoom, renameRoom, setRoomGrant } from '@/server/chat/rooms';

const intents = ['rename', 'grant', 'delete'];

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'chat', log: 'Could not manage the room:' }, async (account) => {
    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (typeof intent !== 'string' || !intents.includes(intent)) return failure(400, 'Ungültige Anfrage.');

    const result = intent === 'rename' ? await renameRoom(account, id, form?.get('name'))
      : intent === 'delete' ? await deleteRoom(account, id)
        : await setRoomGrant(account, id, form?.get('groupId'), form?.get('access'));

    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result === 'not-found') return failure(404, 'Diesen Raum oder diese Gruppe gibt es nicht mehr.');
    if (result === 'invalid') {
      return failure(422, intent === 'rename' ? 'Gib einen Raumnamen mit 1 bis 80 Zeichen ein.' : 'Diese Freigabe gibt es nicht.');
    }
    if (result === 'duplicate') return failure(409, 'Einen Raum mit diesem Namen gibt es bereits.');
    if (result === 'system-room') return failure(409, 'Der Systemraum „Allgemein“ kann nicht geändert werden.');
    if (result === 'admin-group') return failure(409, 'Admins haben in jedem Raum alle Rechte.');
    return answer(typeof result === 'string' ? { result } : result);
  });
}
