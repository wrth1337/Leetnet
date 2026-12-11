import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { formatFileCount } from '@/domain/file-size';
import { deleteCategory, moveCategory, renameCategory, setCategoryGrant } from '@/server/files/categories';
import { currentLanguage } from '@/app/language-http';

const intents = ['rename', 'move', 'grant', 'delete'];

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'files', log: 'Could not manage the category:' }, async (account, texts) => {
    const messages = texts.adminContent.categories.server;
    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (typeof intent !== 'string' || !intents.includes(intent)) return failure(400, texts.common.invalidRequest);

    const result = intent === 'rename' ? await renameCategory(account, id, form?.get('name'))
      : intent === 'move' ? await moveCategory(account, id, form?.get('direction'))
        : intent === 'delete' ? await deleteCategory(account, id)
          : await setCategoryGrant(account, id, form?.get('groupId'), form?.get('access'));

    if (result === 'forbidden') return failure(403, texts.admin.forbidden);
    if (result === 'not-found') return failure(404, messages.notFound);
    if (result === 'invalid') {
      if (intent === 'rename') return failure(422, messages.invalidName);
      return failure(422, intent === 'move' ? texts.common.invalidRequest : messages.invalidGrant);
    }
    if (result === 'duplicate') return failure(409, messages.duplicate);
    if (result === 'admin-group') return failure(409, messages.adminGroup);
    if (typeof result === 'object') {
      return failure(409, messages.notEmpty(formatFileCount(await currentLanguage(), result.fileCount)));
    }
    return answer({ result });
  });
}
