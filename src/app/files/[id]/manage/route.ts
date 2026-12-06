// Renaming, moving and deleting one file; GET tells an admin where it can be moved.
import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import { maximumFileNameLength } from '@/domain/file-names';
import { deleteFile, listMoveTargets, moveFile, renameFile, type FileRejection } from '@/server/files/manage';

type Context = { params: Promise<{ id: string }> };

const intents = ['rename', 'move', 'delete'];

function rejected(rejection: FileRejection) {
  switch (rejection) {
    case 'not-found': return failure(404, 'Diese Datei gibt es nicht mehr.', rejection);
    case 'forbidden': return failure(403, 'Dafür fehlt dir das Recht.', rejection);
    case 'target-gone': return failure(404, 'Die Zielkategorie gibt es nicht mehr.', rejection);
    case 'invalid':
      return failure(422, `Gib einen Dateinamen mit 1 bis ${maximumFileNameLength} Zeichen ohne „/“ und „\\“ ein.`, rejection);
  }
}

export async function GET(request: NextRequest, { params }: Context) {
  return withSignedInAccount(request, { log: 'Could not list the move targets:', failed: 'Laden fehlgeschlagen.' }, async (account) => {
    const result = await listMoveTargets(account, (await params).id);
    return typeof result === 'string' ? rejected(result) : answer(result);
  });
}

export async function POST(request: NextRequest, { params }: Context) {
  return withSignedInAccount(request, { log: 'Could not manage the file:' }, async (account) => {
    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (typeof intent !== 'string' || !intents.includes(intent)) return failure(400, 'Ungültige Anfrage.');

    const result = intent === 'rename' ? await renameFile(account, id, form?.get('name'))
      : intent === 'move' ? await moveFile(account, id, form?.get('categoryId'))
        : await deleteFile(account, id);
    if (result === 'saved' || result === 'deleted') return answer({ result });
    // An unusable target is not a problem of the name.
    if (intent === 'move' && result === 'invalid') return failure(422, 'Ungültige Anfrage.', result);
    return rejected(result);
  });
}
