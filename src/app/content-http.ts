import type { NextRequest } from 'next/server';
import { answer, failure, readForm, withSignedInAccount, type SessionAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import type { ContentKind } from '@/domain/content-input';
import { createAnnouncement, updateAnnouncement, type AnnouncementSaveResult } from '@/server/announcements';
import { createPage, updatePage, type PageSaveResult, type ParentProblem } from '@/server/pages';
import type { PageReadersProblem } from '@/domain/page-permissions';

type Problem = ParentProblem | PageReadersProblem;

// 'no-groups' has one wording per kind and is named there.
const problems: Record<Exclude<Problem, 'no-groups'>, { message: (texts: Texts['content']['server']) => string; status: number }> = {
  'invalid-audience': { message: (texts) => texts.invalidAudience, status: 422 },
  'unknown-group': { message: (texts) => texts.unknownGroup, status: 422 },
  self: { message: (texts) => texts.self, status: 422 },
  missing: { message: (texts) => texts.missing, status: 422 },
  'parent-is-subpage': { message: (texts) => texts.parentIsSubpage, status: 422 },
  'has-subpages': { message: (texts) => texts.hasSubpages, status: 422 },
  conflict: { message: (texts) => texts.conflict, status: 409 },
};

const readersOf = (form: FormData | null) => ({ mode: form?.get('readers'), groupIds: form?.getAll('readerGroupIds') ?? [] });

// Pages and announcements are saved through the same editor, so their entries share one flow and differ in the use case.
const kinds = {
  page: {
    create: (account: SessionAccount, form: FormData | null) =>
      createPage(account, form?.get('title'), form?.get('body'), form?.get('parentId'), readersOf(form)),
    update: (account: SessionAccount, id: string, form: FormData | null) =>
      updatePage(account, id, form?.get('title'), form?.get('body'), form?.get('parentId'), readersOf(form)),
  },
  announcement: {
    create: (account: SessionAccount, form: FormData | null) =>
      createAnnouncement(account, form?.get('title'), form?.get('body'), readersOf(form)),
    update: (account: SessionAccount, id: string, form: FormData | null) =>
      updateAnnouncement(account, id, form?.get('title'), form?.get('body'), readersOf(form)),
  },
} as const;

export async function createContentFromRequest(request: NextRequest, kind: ContentKind) {
  return saveFromRequest(request, kind, 'createForbidden', kinds[kind].create);
}

export async function updateContentFromRequest(request: NextRequest, kind: ContentKind, id: string) {
  return saveFromRequest(request, kind, 'updateForbidden', (account, form) => kinds[kind].update(account, id, form));
}

async function saveFromRequest(
  request: NextRequest, kind: ContentKind, forbidden: 'createForbidden' | 'updateForbidden',
  save: (account: SessionAccount, form: FormData | null) => Promise<PageSaveResult | AnnouncementSaveResult>,
) {
  const failed = (texts: Texts) => texts.content.server[kind].failed;
  return withSignedInAccount(request, { log: `Could not save the ${kind}:`, failed, feature: `${kind}s` }, async (account, allTexts) => {
    const texts = allTexts.content.server;
    const result = await save(account, await readForm(request));
    if (typeof result === 'object') return answer(result);
    if (result === 'not-found') return failure(404, texts[kind].notFound);
    if (result === 'forbidden') return failure(403, texts[kind][forbidden]);
    if (result === 'invalid') return failure(422, texts.invalid);
    if (result === 'no-groups') return failure(422, texts[kind].noGroups);
    return failure(problems[result].status, problems[result].message(texts));
  });
}
