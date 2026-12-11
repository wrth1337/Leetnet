import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { formatFileCount } from '@/domain/file-size';
import { deleteCategory, moveCategory, renameCategory, setCategoryGrant } from '@/server/files/categories';
import { currentLanguage } from '@/app/language-http';

const intents = ['rename', 'move', 'grant', 'delete'];

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withSignedInAccount(request, { feature: 'files', log: 'Could not manage the category:' }, async (account) => {
    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (typeof intent !== 'string' || !intents.includes(intent)) return failure(400, 'Ungültige Anfrage.');

    const result = intent === 'rename' ? await renameCategory(account, id, form?.get('name'))
      : intent === 'move' ? await moveCategory(account, id, form?.get('direction'))
        : intent === 'delete' ? await deleteCategory(account, id)
          : await setCategoryGrant(account, id, form?.get('groupId'), form?.get('access'));

    if (result === 'forbidden') return failure(403, 'Du hast keinen Zugriff auf die Verwaltung.');
    if (result === 'not-found') return failure(404, 'Diese Kategorie oder diese Gruppe gibt es nicht mehr.');
    if (result === 'invalid') {
      if (intent === 'rename') return failure(422, 'Gib einen Kategorienamen mit 1 bis 80 Zeichen ein.');
      return failure(422, intent === 'move' ? 'Ungültige Anfrage.' : 'Diese Freigabe gibt es nicht.');
    }
    if (result === 'duplicate') return failure(409, 'Eine Kategorie mit diesem Namen gibt es bereits.');
    if (result === 'admin-group') return failure(409, 'Admins haben in jeder Kategorie alle Rechte.');
    if (typeof result === 'object') {
      return failure(409, `Die Kategorie enthält ${formatFileCount(await currentLanguage(), result.fileCount)} und kann nicht gelöscht werden.`);
    }
    return answer({ result });
  });
}
