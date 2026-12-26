import type { NextRequest } from 'next/server';
import { requestLanguage } from '@/app/language-http';
import { answer, failure, readForm, versionConflict, withSignedInAccount, type SessionAccount } from '@/app/route-http';
import type { Texts } from '@/domain/i18n/texts';
import type { ContentEditorState } from '@/domain/content-conflict';
import type { ContentKind } from '@/domain/content-input';
import type { VersionConflict } from '@/domain/edit-version';
import type { Language } from '@/domain/i18n/languages';
import { announcementEditorState, createAnnouncement, updateAnnouncement, type AnnouncementSaveResult } from '@/server/announcements';
import { createPage, pageEditorState, updatePage, type PageSaveResult, type ParentProblem } from '@/server/pages';
import type { PageReadersProblem } from '@/domain/page-permissions';
import type { PollProblem } from '@/domain/polls';
import type { PollForm } from '@/server/polls';

type Problem = ParentProblem | PageReadersProblem | PollProblem | 'poll-locked' | 'version-missing';

// 'no-groups' has one wording per kind and is named there.
const problems: Record<Exclude<Problem, 'no-groups'>, { message: (texts: Texts['content']['server']) => string; status: number }> = {
  'invalid-audience': { message: (texts) => texts.invalidAudience, status: 422 },
  'unknown-group': { message: (texts) => texts.unknownGroup, status: 422 },
  self: { message: (texts) => texts.self, status: 422 },
  missing: { message: (texts) => texts.missing, status: 422 },
  'parent-is-subpage': { message: (texts) => texts.parentIsSubpage, status: 422 },
  'has-subpages': { message: (texts) => texts.hasSubpages, status: 422 },
  conflict: { message: (texts) => texts.conflict, status: 409 },
  'poll-invalid': { message: (texts) => texts.poll.invalid, status: 422 },
  'poll-options': { message: (texts) => texts.poll.options, status: 422 },
  'poll-duplicate': { message: (texts) => texts.poll.duplicate, status: 422 },
  'poll-end-past': { message: (texts) => texts.poll.endPast, status: 422 },
  'poll-locked': { message: (texts) => texts.poll.locked, status: 409 },
  'version-missing': { message: (texts) => texts.versionMissing, status: 422 },
};

const readersOf = (form: FormData | null) => ({ mode: form?.get('readers'), groupIds: form?.getAll('readerGroupIds') ?? [] });

// No `poll` field: the poll stays as it is. The feature switch is checked where the change is applied.
const pollOf = (form: FormData | null): PollForm | undefined => {
  const action = form?.get('poll');
  if (action === 'remove') return { remove: true };
  if (action !== 'save') return undefined;
  return {
    remove: false,
    fields: { question: form?.get('pollQuestion'), options: form?.getAll('pollOptions') ?? [], multiple: form?.get('pollMultiple'), endsAt: form?.get('pollEndsAt') },
  };
};

type Saved = Exclude<PageSaveResult | AnnouncementSaveResult, { outdated: unknown }>;
type SaveResult = Saved | { conflict: VersionConflict<ContentEditorState> };

// An outdated save is answered with the stored entry as the editor holds it.
const conflictOf = (stored: { version: number; changedBy: string | null; updatedAt: Date }, current: ContentEditorState) =>
  ({ conflict: { version: stored.version, changedBy: stored.changedBy, changedAt: stored.updatedAt.toISOString(), current } });

// Pages and announcements are saved through the same editor, so their entries share one flow and differ in the use case.
const kinds = {
  page: {
    create: (account: SessionAccount, form: FormData | null) =>
      createPage(account, form?.get('title'), form?.get('body'), form?.get('parentId'), readersOf(form)),
    update: async (account: SessionAccount, id: string, form: FormData | null, language: Language): Promise<SaveResult> => {
      const result = await updatePage(account, id, form?.get('version'), form?.get('title'), form?.get('body'), form?.get('parentId'), readersOf(form));
      if (typeof result !== 'object' || !('outdated' in result)) return result;
      return conflictOf(result.outdated, await pageEditorState(language, account, result.outdated));
    },
  },
  announcement: {
    create: (account: SessionAccount, form: FormData | null) =>
      createAnnouncement(account, form?.get('title'), form?.get('body'), readersOf(form), pollOf(form)),
    update: async (account: SessionAccount, id: string, form: FormData | null, language: Language): Promise<SaveResult> => {
      const result = await updateAnnouncement(account, id, form?.get('version'), form?.get('title'), form?.get('body'), readersOf(form), pollOf(form));
      if (typeof result !== 'object' || !('outdated' in result)) return result;
      return conflictOf(result.outdated, await announcementEditorState(language, result.outdated));
    },
  },
} as const;

export async function createContentFromRequest(request: NextRequest, kind: ContentKind) {
  return saveFromRequest(request, kind, 'createForbidden', kinds[kind].create);
}

export async function updateContentFromRequest(request: NextRequest, kind: ContentKind, id: string) {
  return saveFromRequest(request, kind, 'updateForbidden', (account, form) =>
    kinds[kind].update(account, id, form, requestLanguage(request, account)));
}

async function saveFromRequest(
  request: NextRequest, kind: ContentKind, forbidden: 'createForbidden' | 'updateForbidden',
  save: (account: SessionAccount, form: FormData | null) => Promise<SaveResult>,
) {
  const failed = (texts: Texts) => texts.content.server[kind].failed;
  return withSignedInAccount(request, { log: `Could not save the ${kind}:`, failed, feature: `${kind}s` }, async (account, allTexts) => {
    const texts = allTexts.content.server;
    const result = await save(account, await readForm(request));
    if (typeof result === 'object' && 'conflict' in result) return versionConflict(texts[kind].versionConflict, result.conflict);
    if (typeof result === 'object') return answer(result);
    if (result === 'not-found') return failure(404, texts[kind].notFound);
    if (result === 'forbidden') return failure(403, texts[kind][forbidden]);
    if (result === 'invalid') return failure(422, texts.invalid);
    if (result === 'no-groups') return failure(422, texts[kind].noGroups);
    return failure(problems[result].status, problems[result].message(texts));
  });
}
