import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { URL } from 'node:url';
import { changedTextKeys, selectTests, textConsumers } from '../../scripts/affected-selection.mjs';

const config = JSON.parse(readFileSync(new URL('../affected.json', import.meta.url), 'utf8'));

// A small app with the real mapping: two views, a button both use and a server function behind one of them.
const graph = new Map([
  ['src/app/admin/chat-rooms/page.tsx', ['src/ui/admin/rooms-view.tsx']],
  ['src/app/schedule/page.tsx', ['src/ui/schedule/schedule-view.tsx', 'src/server/schedule.ts']],
  ['src/ui/admin/rooms-view.tsx', ['src/ui/components/button.tsx', 'src/domain/i18n/texts.ts']],
  ['src/ui/schedule/schedule-view.tsx', ['src/ui/components/button.tsx']],
  ['src/server/main.ts', ['src/server/client-address.ts']],
  ['src/domain/i18n/texts.ts', ['src/domain/i18n/texts-de.ts']],
  ['src/domain/i18n/texts-de.ts', ['src/domain/i18n/texts/adminContent.de.ts']],
  ['tests/unit/schedule.test.ts', ['src/server/schedule.ts']],
]);
const tests = [
  'tests/unit/i18n.test.ts', 'tests/unit/schedule.test.ts', 'tests/unit/docs-links.test.ts',
  'tests/integration/admin-rooms.test.ts', 'tests/integration/schedule.test.ts', 'tests/integration/home-schedule.test.ts',
  'tests/browser/admin-rooms.test.ts', 'tests/browser/language-admin-content.test.ts', 'tests/browser/schedule.test.ts',
  'tests/browser/component-gallery.test.ts',
];
const select = (paths, options = {}) => selectTests({
  changes: paths.map((path) => ({ path })), graph, tests, config, consumersOf: () => [], ...options,
});
const bySuite = (selection) => Object.fromEntries(selection.map(({ suite, all, files }) => [suite, all ? 'all' : files.map((file) => file.split('/').at(-1).replace('.test.ts', ''))]));

test('A change to one view runs the tests of that view only.', () => {
  assert.deepEqual(bySuite(select(['src/ui/admin/rooms-view.tsx'])), {
    integration: ['admin-rooms'],
    browser: ['admin-rooms', 'language-admin-content'],
  });
});

test('A component runs the gallery and every view that uses it.', () => {
  assert.deepEqual(bySuite(select(['src/ui/components/button.tsx'])), {
    integration: ['admin-rooms', 'home-schedule', 'schedule'],
    browser: ['admin-rooms', 'component-gallery', 'language-admin-content', 'schedule'],
  });
});

test('A server function runs the unit tests that import it and the tests of its views.', () => {
  assert.deepEqual(bySuite(select(['src/server/schedule.ts'])), {
    unit: ['schedule'],
    integration: ['home-schedule', 'schedule'],
    browser: ['schedule'],
  });
});

test('A text module runs the i18n test and the views that show the texts, not everything that imports the texts.', () => {
  const selection = select(['src/domain/i18n/texts/adminContent.de.ts'], { consumersOf: () => ['src/ui/admin/rooms-view.tsx'] });
  assert.deepEqual(bySuite(selection), {
    unit: ['i18n'],
    integration: ['admin-rooms'],
    browser: ['admin-rooms', 'language-admin-content'],
  });
});

test('A migration runs every suite, the system tests included.', () => {
  assert.deepEqual(bySuite(select(['db/migrations/V099__example.sql'])), { unit: 'all', integration: 'all', browser: 'all', system: 'all' });
});

test('Sessions, dependencies and files in no area run the suites, documents do not.', () => {
  const all = { unit: 'all', integration: 'all', browser: 'all' };
  assert.deepEqual(bySuite(select(['src/server/accounts/sessions.ts'])), all);
  assert.deepEqual(bySuite(select(['package.json'], { dependenciesChanged: true })), all);
  assert.deepEqual(bySuite(select(['src/server/client-address.ts'])), all);
  assert.deepEqual(bySuite(select(['package.json'])), {});
  assert.deepEqual(bySuite(select(['docs/development.md'])), { unit: ['docs-links'] });
});

test('A removed file in no area runs nothing, its importers are among the changes.', () => {
  assert.deepEqual(select([], { changes: [{ path: 'src/ui/old.tsx', deleted: true }] }), []);
});

test('Changed text keys and their readers narrow a text module to single views.', () => {
  const diff = "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-  create: 'Anlegen',\n+  create: 'Neu',\n+  rows: { empty: 'Leer' },\n";
  assert.deepEqual(changedTextKeys(diff), ['create', 'rows', 'empty']);
  const sources = new Map([
    ['src/a.tsx', 'const texts = useTexts().adminContent.rooms; texts.create;'],
    ['src/b.tsx', 'const texts = useTexts().adminContent.pages; texts.title; // create'],
    ['src/c.tsx', 'useTexts().navigation.adminContent;'],
  ]);
  assert.deepEqual(textConsumers('adminContent', ['create'], sources, new Map()), ['src/a.tsx']);
  assert.deepEqual(textConsumers('adminContent', ['unused'], sources, new Map()), ['src/a.tsx', 'src/b.tsx']);
});
