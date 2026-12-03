import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrangePages, checkParent, menuEntries } from '../../src/domain/page-hierarchy';

const topLevel = { id: '2', parentId: null };

test('Eine Seite ohne eigene Unterseiten kann einer übergeordneten Seite zugeordnet werden.', () => {
  assert.equal(checkParent({ pageId: '1', parent: topLevel, hasSubpages: false }), 'ok');
  assert.equal(checkParent({ pageId: null, parent: topLevel, hasSubpages: false }), 'ok');
});

test('Selbst-Zuordnung, zweite Ebene und unbekannte Seiten werden abgewiesen.', () => {
  assert.equal(checkParent({ pageId: '2', parent: topLevel, hasSubpages: false }), 'self');
  assert.equal(checkParent({ pageId: '1', parent: { id: '3', parentId: '2' }, hasSubpages: false }), 'parent-is-subpage');
  assert.equal(checkParent({ pageId: '1', parent: topLevel, hasSubpages: true }), 'has-subpages');
  assert.equal(checkParent({ pageId: '1', parent: null, hasSubpages: false }), 'missing');
});

const page = (id: string, position: number, parentId: string | null = null, inNavigation = false) =>
  ({ id, title: `Seite ${id}`, position, parentId, inNavigation });

const pages = [
  page('1', 9), page('2', 5, null, true), page('3', 4, null, true),
  page('4', 8, '2'), page('5', 7, '2'), page('6', 6, '1'),
];

test('Menüseiten stehen nach Position vorn, Unterseiten nach Position unter ihrer Seite.', () => {
  const tree = arrangePages(pages);
  assert.deepEqual(tree.map((entry) => [entry.id, entry.canMoveUp, entry.canMoveDown]),
    [['3', false, true], ['2', true, false], ['1', false, false]]);
  assert.deepEqual(tree[1]!.subpages.map((child) => [child.id, child.canMoveUp, child.canMoveDown]), [['5', false, true], ['4', true, false]]);
});

test('Im Menü erscheint eine Seite mit Unterseiten als Aufklappmenü, sie selbst zuerst; andere Seiten fehlen.', () => {
  assert.deepEqual(menuEntries(pages), [
    { id: '3', title: 'Seite 3' },
    { id: '2', title: 'Seite 2', children: [{ id: '2', title: 'Seite 2' }, { id: '5', title: 'Seite 5' }, { id: '4', title: 'Seite 4' }] },
  ]);
});
