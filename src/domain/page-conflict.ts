// What happens to the page editor's input when a newer version was saved in the meantime (domain/edit-version.ts).
import { normalizeContentInput } from './content-input';
import type { PageEditorState } from './pages';

// The fields a version conflict is about, and what the server holds of them.
export type PageInput = { title: string; body: string; parentId: string; restricted: boolean; readerIds: string[] };
export type SavedInput = { title: string; body: string; parentId: string; readerChoice: string; poll: string };

// One comparable value for the choice, whatever order the groups were ticked in.
export const readersKey = (restricted: boolean, selected: readonly string[]) =>
  (restricted ? `groups:${[...selected].sort().join()}` : 'all');

export const inputOf = ({ title, body, hierarchy, readers }: PageEditorState): PageInput => ({
  title, body, parentId: hierarchy?.parentId ?? '', restricted: readers.selected.length > 0, readerIds: readers.selected,
});

export const savedOf = (theirs: PageInput, poll: string): SavedInput => ({
  title: theirs.title, body: theirs.body, parentId: theirs.parentId,
  readerChoice: readersKey(theirs.restricted, theirs.readerIds), poll,
});

// Puts the own input on top of the newer version: settings nobody touched here follow the newer one, so that saving
// never undoes them. Title and text stay as typed. An own choice that is no longer on offer (a deleted group or parent
// page) is dropped, because nobody could untick it. A restriction stays one, so a page is never opened by itself.
export function rebase(input: PageInput, base: SavedInput, state: PageEditorState): PageInput {
  const theirs = inputOf(state);
  const groups = new Set(state.readers.groups.map((group) => group.id));
  const ownReaders = readersKey(input.restricted, input.readerIds) !== base.readerChoice;
  const parentOffered = input.parentId === '' || Boolean(state.hierarchy && !state.hierarchy.hasSubpages
    && state.hierarchy.options.some((option) => option.id === input.parentId));
  return {
    title: input.title, body: input.body,
    parentId: input.parentId !== base.parentId && parentOffered ? input.parentId : theirs.parentId,
    restricted: ownReaders ? input.restricted : theirs.restricted,
    readerIds: ownReaders ? input.readerIds.filter((id) => groups.has(id)) : theirs.readerIds,
  };
}

// True when the newer version already says what was typed, e.g. because the answer to an earlier save got lost.
export function sameAsTyped(input: PageInput, base: SavedInput, state: PageEditorState): boolean {
  const theirs = inputOf(state);
  const mine = normalizeContentInput(input.title, input.body);
  const next = rebase(input, base, state);
  return mine !== null && mine.title === theirs.title && mine.body === theirs.body && next.parentId === theirs.parentId
    && readersKey(next.restricted, next.readerIds) === readersKey(theirs.restricted, theirs.readerIds);
}
