import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { isEntityId } from '@/domain/entity-id';
import { addGroupMember, deleteGroup, removeGroupMember, renameGroup, setGroupColor, setGroupGrant } from '@/server/group-management';

const intents = ['add-member', 'remove-member', 'grant', 'revoke', 'rename', 'delete', 'color'];

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { log: 'Could not manage the group:' }, async (account, texts) => {
    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    const accountId = form?.get('accountId');
    if (!isEntityId(id) || typeof intent !== 'string' || !intents.includes(intent)) return failure(400, texts.common.invalidRequest);
    if ((intent === 'add-member' || intent === 'remove-member') && !isEntityId(accountId)) {
      return failure(400, texts.common.invalidRequest);
    }

    const result = intent === 'add-member' ? await addGroupMember(account, id, accountId as string)
      : intent === 'remove-member' ? await removeGroupMember(account, id, accountId as string)
        : intent === 'rename' ? await renameGroup(account, id, form?.get('name'))
          : intent === 'delete' ? await deleteGroup(account, id)
            : intent === 'color' ? await setGroupColor(account, id, form?.get('color'))
              : await setGroupGrant(account, id, form?.get('action'), intent === 'grant');

    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'not-found') return failure(404, texts.admin.server.groupNotFound);
    if (result === 'invalid') {
      return failure(422, intent === 'rename' ? texts.admin.server.invalidGroupName : texts.admin.server.invalidGrant);
    }
    if (result === 'feature-off') return failure(403, texts.features.offMessage, result);
    if (result === 'invalid-color') return failure(422, texts.admin.server.invalidColor);
    if (result === 'reserved') return failure(409, texts.admin.server.reservedGroupName);
    if (result === 'duplicate') return failure(409, texts.admin.server.duplicateGroup);
    if (result === 'default-group') {
      return failure(409, intent === 'delete'
        ? texts.admin.server.deleteDefaultGroup
        : texts.admin.server.leaveDefaultGroup);
    }
    if (result === 'built-in-admin') return failure(409, texts.admin.server.builtInAdmin);
    if (result === 'admin-group') {
      return failure(409, intent === 'rename'
        ? texts.admin.server.renameAdminGroup
        : texts.admin.server.adminGroupGrants);
    }
    return answer(typeof result === 'string' ? { result } : result);
  });
}
