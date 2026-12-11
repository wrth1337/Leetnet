// Renaming, moving and deleting one file; GET tells an admin where it can be moved.
import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import { maximumFileNameLength } from '@/domain/file-names';
import { deleteFile, listMoveTargets, moveFile, renameFile, type FileRejection } from '@/server/files/manage';

type Context = { params: Promise<{ id: string }> };

const intents = ['rename', 'move', 'delete'];

function rejected(texts: Texts, rejection: FileRejection) {
  const messages = texts.files.server;
  switch (rejection) {
    case 'not-found': return failure(404, messages.fileGone, rejection);
    case 'forbidden': return failure(403, messages.forbidden, rejection);
    case 'target-gone': return failure(404, messages.targetGone, rejection);
    case 'invalid': return failure(422, messages.invalidName(maximumFileNameLength), rejection);
  }
}

export async function GET(request: NextRequest, { params }: Context) {
  return withSignedInAccount(request, { feature: 'files', log: 'Could not list the move targets:', failed: (texts) => texts.files.server.loadFailed }, async (account, texts) => {
    const result = await listMoveTargets(account, (await params).id);
    return typeof result === 'string' ? rejected(texts, result) : answer(result);
  });
}

export async function POST(request: NextRequest, { params }: Context) {
  return withSignedInAccount(request, { feature: 'files', log: 'Could not manage the file:' }, async (account, texts) => {
    const { id } = await params;
    const form = await readForm(request);
    const intent = form?.get('intent');
    if (typeof intent !== 'string' || !intents.includes(intent)) return failure(400, texts.common.invalidRequest);

    const result = intent === 'rename' ? await renameFile(account, id, form?.get('name'))
      : intent === 'move' ? await moveFile(account, id, form?.get('categoryId'))
        : await deleteFile(account, id);
    if (result === 'saved' || result === 'deleted') return answer({ result });
    // An unusable target is not a problem of the name.
    if (intent === 'move' && result === 'invalid') return failure(422, texts.common.invalidRequest, result);
    return rejected(texts, result);
  });
}
