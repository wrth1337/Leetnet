import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inputOf, rebase, sameAsTyped, savedOf } from '../../src/domain/content-conflict';
import type { PageEditorState } from '../../src/domain/pages';

const state = (changes: Partial<{ title: string; body: string; selected: string[]; groups: string[]; parentId: string | null; options: string[]; hasSubpages: boolean }> = {}): PageEditorState => ({
  title: changes.title ?? 'Titel', body: changes.body ?? 'Text', images: [],
  readers: { groups: (changes.groups ?? ['1', '2']).map((id) => ({ id, name: id, color: 'neutral' })), selected: changes.selected ?? [] },
  hierarchy: {
    options: (changes.options ?? ['7']).map((id) => ({ id, title: id })), parentId: changes.parentId ?? null,
    hasSubpages: changes.hasSubpages ?? false, inNavigation: false,
  },
});
const opened = state();
const typed = { ...inputOf(opened), body: 'Mein Text' };
const base = savedOf(inputOf(opened), '');

test('Settings nobody touched follow the newer version, own ones stay.', () => {
  const newer = state({ body: 'Neuer Text', selected: ['2'], parentId: '7' });
  assert.deepEqual(rebase(typed, base, newer), { title: 'Titel', body: 'Mein Text', parentId: '7', restricted: true, readerIds: ['2'] });
  const own = { ...typed, restricted: true, readerIds: ['1'] };
  assert.deepEqual(rebase(own, base, state({ selected: ['2'] })).readerIds, ['1']);
});

test('A chosen group or parent page that no longer exists is dropped, and the restriction stays one.', () => {
  const own = { ...typed, restricted: true, readerIds: ['1'], parentId: '7' };
  const next = rebase(own, base, state({ groups: ['2'], options: [] }));
  assert.deepEqual([next.restricted, next.readerIds, next.parentId], [true, [], '']);
  assert.equal(rebase(own, base, state({ hasSubpages: true })).parentId, '');
});

test('A newer version that says what was typed is recognised, also with other surrounding space.', () => {
  assert.equal(sameAsTyped({ ...typed, title: ' Titel ' }, base, state({ body: 'Mein Text' })), true);
  assert.equal(sameAsTyped(typed, base, state({ body: 'Neuer Text' })), false);
  assert.equal(sameAsTyped({ ...typed, restricted: true, readerIds: ['1'] }, base, state({ body: 'Mein Text' })), false);
});
