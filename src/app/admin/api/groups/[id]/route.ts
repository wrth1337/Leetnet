import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { isEntityId } from '@/domain/entity-id';
import { addGroupMember, deleteGroup, removeGroupMember, renameGroup, setGroupColor, setGroupGrant } from '@/server/group-management';

const intents = ['add-member', 'remove-member', 'grant', 'revoke', 'rename', 'delete', 'color'];

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { log: 'Could not manage the group:' }, async (account) => {
    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    const accountId = form?.get('accountId');
    if (!isEntityId(id) || typeof intent !== 'string' || !intents.includes(intent)) return failure(400, 'Ungültige Anfrage.');
    if ((intent === 'add-member' || intent === 'remove-member') && !isEntityId(accountId)) {
      return failure(400, 'Ungültige Anfrage.');
    }

    const result = intent === 'add-member' ? await addGroupMember(account, id, accountId as string)
      : intent === 'remove-member' ? await removeGroupMember(account, id, accountId as string)
        : intent === 'rename' ? await renameGroup(account, id, form?.get('name'))
          : intent === 'delete' ? await deleteGroup(account, id)
            : intent === 'color' ? await setGroupColor(account, id, form?.get('color'))
              : await setGroupGrant(account, id, form?.get('action'), intent === 'grant');

    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result === 'not-found') return failure(404, 'Diese Gruppe oder dieses Konto gibt es nicht oder es ist nicht änderbar.');
    if (result === 'invalid') {
      return failure(422, intent === 'rename' ? 'Gib einen Gruppennamen mit 1 bis 80 Zeichen ein.' : 'Diese Freigabe gibt es nicht.');
    }
    if (result === 'invalid-color') return failure(422, 'Diese Farbe gibt es nicht.');
    if (result === 'duplicate') return failure(409, 'Eine Gruppe mit diesem Namen gibt es bereits.');
    if (result === 'default-group') {
      return failure(409, intent === 'delete'
        ? 'Die Standardgruppen „Teilnehmer“ und „Admin“ können nicht gelöscht werden.'
        : 'Aus der Standardgruppe „Teilnehmer“ kann niemand entfernt werden.');
    }
    if (result === 'built-in-admin') return failure(409, 'Das eingebaute Admin-Konto bleibt immer in der Gruppe „Admin“.');
    if (result === 'admin-group') {
      return failure(409, intent === 'rename'
        ? 'Die Gruppe „Admin“ kann nicht umbenannt werden.'
        : 'Die Gruppe „Admin“ hat immer alle Rechte; ihre Freigaben sind nicht einzeln änderbar.');
    }
    return answer(typeof result === 'string' ? { result } : result);
  });
}
