import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount, type SessionAccount } from '@/app/route-http';
import type { ContentKind } from '@/domain/content-input';
import { createAnnouncement, updateAnnouncement } from '@/server/announcements';
import { createPage, updatePage, type PageSaveResult, type ParentProblem } from '@/server/pages';

const parentProblems: Record<ParentProblem, { message: string; status: number }> = {
  self: { message: 'Eine Seite kann nicht ihre eigene Unterseite sein.', status: 422 },
  missing: { message: 'Die übergeordnete Seite existiert nicht mehr.', status: 422 },
  'parent-is-subpage': { message: 'Die gewählte Seite ist selbst eine Unterseite. Es gibt nur eine Ebene.', status: 422 },
  'has-subpages': { message: 'Diese Seite hat eigene Unterseiten und kann deshalb nicht untergeordnet werden.', status: 422 },
  conflict: { message: 'Die Seitenhierarchie wurde gleichzeitig geändert. Lade die Seite neu und versuche es erneut.', status: 409 },
};

// Pages and announcements are saved through the same editor, so their entries share one flow and differ in the use case.
const kinds = {
  page: {
    create: (account: SessionAccount, form: FormData | null) => createPage(account, form?.get('title'), form?.get('body'), form?.get('parentId')),
    update: (account: SessionAccount, id: string, form: FormData | null) => updatePage(account, id, form?.get('title'), form?.get('body'), form?.get('parentId')),
    createForbidden: 'Du darfst keine Seiten veröffentlichen.',
    updateForbidden: 'Du darfst diese Seite nicht bearbeiten.',
    notFound: 'Die Seite existiert nicht.',
    failed: 'Die Seite konnte nicht gespeichert werden. Versuche es erneut.',
  },
  announcement: {
    create: (account: SessionAccount, form: FormData | null) => createAnnouncement(account, form?.get('title'), form?.get('body')),
    update: (account: SessionAccount, id: string, form: FormData | null) => updateAnnouncement(account, id, form?.get('title'), form?.get('body')),
    createForbidden: 'Du darfst keine Ankündigungen veröffentlichen.',
    updateForbidden: 'Du darfst diese Ankündigung nicht bearbeiten.',
    notFound: 'Die Ankündigung existiert nicht.',
    failed: 'Die Ankündigung konnte nicht gespeichert werden. Versuche es erneut.',
  },
} as const;

export async function createContentFromRequest(request: NextRequest, kind: ContentKind) {
  const texts = kinds[kind];
  return saveFromRequest(request, kind, texts.createForbidden, texts.create);
}

export async function updateContentFromRequest(request: NextRequest, kind: ContentKind, id: string) {
  const texts = kinds[kind];
  return saveFromRequest(request, kind, texts.updateForbidden, (account, form) => texts.update(account, id, form));
}

async function saveFromRequest(
  request: NextRequest, kind: ContentKind, forbidden: string,
  save: (account: SessionAccount, form: FormData | null) => Promise<PageSaveResult>,
) {
  return withSignedInAccount(request, { log: `Could not save the ${kind}:`, failed: kinds[kind].failed }, async (account) => {
    const result = await save(account, await readForm(request));
    if (typeof result === 'object') return answer(result);
    if (result === 'not-found') return failure(404, kinds[kind].notFound);
    if (result === 'forbidden') return failure(403, forbidden);
    if (result === 'invalid') return failure(422, 'Gib einen Titel und einen Text ein.');
    return failure(parentProblems[result].status, parentProblems[result].message);
  });
}
