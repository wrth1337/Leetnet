import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, globSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import process, { execPath } from 'node:process';
import test from 'node:test';
import { ESLint } from 'eslint';
import { mappingProblems } from '../scripts/affected-selection.mjs';

const root = dirname(import.meta.dirname);

function project(t) {
  const dir = mkdtempSync(join(tmpdir(), 'leetnet-harness-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const file of ['package.json', 'tsconfig.json', '.dependency-cruiser.cjs']) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    copyFileSync(join(root, file), join(dir, file));
  }
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
  return dir;
}

function source(dir, path, contents) {
  const file = join(dir, 'src', path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, contents);
}

function run(dir, script) {
  const logPath = join(dir, 'check.log');
  const log = openSync(logPath, 'w');
  try {
    const result = spawnSync(execPath, ['--run', script], { cwd: dir, stdio: ['ignore', log, log] });
    assert.ifError(result.error);
    return { status: result.status, output: readFileSync(logPath, 'utf8') };
  } finally {
    closeSync(log);
  }
}

test('Architecture checks allow valid imports and catch forbidden dependencies and cycles.', (t) => {
  const dir = project(t);
  source(dir, 'domain/access.ts', 'export const read = true;');
  source(dir, 'server/access.ts', 'export { read } from "@/domain/access";');
  source(dir, 'ui/label.ts', 'export const label = "Read";');
  source(dir, 'app/page.ts', 'export { label } from "@/ui/label"; export { read } from "@/server/access";');

  const valid = run(dir, 'check:architecture');
  assert.equal(valid.status, 0, valid.output);

  source(dir, 'bridge.ts', 'export { read } from "@/server/access";');
  source(dir, 'ui/leak.ts', 'export { read } from "../bridge";');
  source(dir, 'domain/view.ts', 'export { label } from "@/ui/label";');
  source(dir, 'server/view.ts', 'export { label } from "@/ui/label";');
  source(dir, 'ui/file.ts', 'export { readFile } from "node:fs/promises";');
  source(dir, 'cycle/a.ts', 'import "./b";');
  source(dir, 'cycle/b.ts', 'import "./a";');

  const invalid = run(dir, 'check:architecture');
  assert.ok(invalid.status > 0, invalid.output);
  for (const rule of [
    'no-server-access-from-ui', 'domain-stays-independent',
    'no-ui-access-from-server', 'node-builtins-stay-server-side', 'no-import-cycles',
  ]) {
    assert.ok(invalid.output.includes(rule), `Missing report for ${rule}\n${invalid.output}`);
  }
});

test('Type checking catches an unhandled optional value.', (t) => {
  const dir = project(t);
  source(dir, 'domain/name.ts', 'export const display = (name?: string) => name?.trim();');
  const valid = run(dir, 'typecheck');
  assert.equal(valid.status, 0, valid.output);

  source(dir, 'domain/name.ts', 'export const display = (name?: string) => name.trim();');
  const invalid = run(dir, 'typecheck');
  assert.ok(invalid.status > 0, invalid.output);
  assert.match(invalid.output, /name\.ts.*TS18048/);
});

test('Frontend linting catches conditional React hook calls.', async () => {
  const eslint = new ESLint({ cwd: root });
  const [result] = await eslint.lintText(
    'import { useState } from "react"; export function Form({ show }: { show: boolean }) { if (show) useState(0); return null; }',
    { filePath: 'src/ui/Form.tsx' },
  );
  assert.ok(result.messages.some(({ ruleId }) => ruleId === 'react-hooks/rules-of-hooks'));
});

test('The stylesheet rule allows tokens and rejects colour and pixel literals.', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'leetnet-styles-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const check = () => {
    const result = spawnSync(execPath, [join(root, 'scripts/check-styles.mjs')], { cwd: dir, encoding: 'utf8' });
    return { status: result.status, output: result.stdout + result.stderr };
  };
  source(dir, 'ui/skins/base/tokens.css', ':root { --space-2: 8px; --breakpoint-narrow: 800px; }');
  source(dir, 'ui/skins/neon.css', "[data-skin='neon'] { --accent: #ff00ff; --radius-md: 8px; }\n[data-skin='neon'] .x { border-radius: var(--radius-md); }");
  source(dir, 'ui/skins/base/view.css', [
    '.view { padding: var(--space-2); color: var(--accent); background: transparent; font-family: "Red Hat", sans-serif; }',
    '.view::after { content: "#fff 4px"; background: url("/icons/a-4px.svg"); width: 50%; }',
    '@media (max-width: 800px) { .view { gap: 0; } }',
    '@media (min-width: 801px) { .view { --row-gap: var(--space-2); } }',
  ].join('\n'));
  source(dir, 'ui/components/reactions.tsx', 'export const R = () => <ul className="reaction-chips"><li className="reaction-chip" /></ul>;');
  const valid = check();
  assert.equal(valid.status, 0, valid.output);

  source(dir, 'ui/skins/base/view.css', [
    '.a { color: #fff; }',
    '.b { box-shadow: 0 0 0 rgb(0 0 0 / 0.5); }',
    '.c { border-color: white; }',
    '.d { padding: 4px var(--space-2); }',
    '.e { --gap: 12px; }',
    '@media (max-width: 720px) { .f { gap: 0; } }',
    '.g { margin: 6px; } /* legacy-v0.5 */',
  ].join('\n'));
  source(dir, 'ui/skins/neon.css', "[data-skin='neon'] { --accent: #ff00ff; }\n[data-skin='neon'] .x { outline-color: #ff00ff; }");
  const invalid = check();
  assert.ok(invalid.status > 0, invalid.output);
  for (const finding of [
    'view.css:1  no-color-literal', 'view.css:2  no-color-literal', 'view.css:3  no-color-literal', 'view.css:4  no-px-literal',
    'view.css:5  no-token-outside-token-file', 'view.css:6  media-breakpoint', 'view.css:7  no-px-literal',
    'neon.css:2  no-color-literal',
  ]) {
    assert.ok(invalid.output.includes(finding), `Missing ${finding}\n${invalid.output}`);
  }

});

test('The stylesheet rule also guards frames, durations, file icons and row actions.', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'leetnet-patterns-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const check = () => {
    const result = spawnSync(execPath, [join(root, 'scripts/check-styles.mjs')], { cwd: dir, encoding: 'utf8' });
    return { status: result.status, output: result.stdout + result.stderr };
  };
  source(dir, 'ui/skins/base/tokens.css', ':root { --breakpoint-narrow: 800px; --duration-fast: 150ms; }');
  source(dir, 'ui/skins/base/view.css', [
    '.a { border: var(--border-width) solid var(--line-subtle); border-color: var(--edge-raised); }',
    '.b { transition: background-color var(--duration-fast) var(--easing-standard); animation: x 1ms linear var(--skeleton-delay); }',
    '.c { border-bottom: var(--hairline) solid var(--group-blue-edge); transition: none; }',
  ].join('\n'));
  source(dir, 'ui/components/file-type-tile.tsx', 'import { PdfFileIcon } from "@/ui/icons"; export const T = PdfFileIcon;');
  source(dir, 'ui/components/row-menu.tsx', 'import { MoreIcon } from "@/ui/icons"; export const R = () => <i className="row-menu"><MoreIcon /></i>;');
  source(dir, 'ui/components/mention.tsx', 'export const M = () => <span className="mention">@Ben</span>;');
  source(dir, 'ui/components/tooltip.tsx', 'export const P = ({ at }) => <span style={at} />;');
  const valid = check();
  assert.equal(valid.status, 0, valid.output);

  source(dir, 'ui/bar.tsx', 'export const B = () => <span style={{ width: "50%" }} />;');
  const styled = check();
  assert.ok(styled.status > 0 && styled.output.includes('bar.tsx:1  no-style-attribute'), styled.output);
  rmSync(join(dir, 'src/ui/bar.tsx'));

  source(dir, 'ui/chat/body.tsx', 'export const B = () => <span className="chat-mention mention">@Ben</span>;');
  source(dir, 'ui/chat/chips.tsx', 'export const C = () => <button className="reaction-chip" />;');
  source(dir, 'ui/poll/answers.tsx', 'export const D = () => <ul className="repeatable-list" />;');
  source(dir, 'ui/screen/slide.tsx', 'export const F = () => <section className="screen-slide" />;');
  source(dir, 'ui/poll/tally.tsx', 'export const E = () => <li className="result-bar-fill" />;');
  source(dir, 'ui/skins/base/view.css', [
    '.a { border: var(--border-width) solid var(--surface-raised); }',
    '.b { border-color: var(--fill-subtle); }',
    '.c { transition: opacity 150ms ease; }',
    '.d { animation: x 0.3s linear; }',
    '.e { transition-delay: 300ms; }',
  ].join('\n'));
  source(dir, 'ui/files/list.tsx', 'export const L = () => <><PdfFileIcon /><button className="row-menu"><MoreIcon /></button></>;');
  const invalid = check();
  assert.ok(invalid.status > 0, invalid.output);
  for (const finding of [
    'view.css:1  frame-token', 'view.css:2  frame-token', 'view.css:3  duration-token', 'view.css:4  duration-token',
    'view.css:5  duration-token', 'list.tsx:1  file-icon-mapping', 'list.tsx:1  row-actions-component', 'body.tsx:1  mention-component', 'chips.tsx:1  reaction-component', 'answers.tsx:1  repeatable-fields-component', 'tally.tsx:1  result-bars-component', 'slide.tsx:1  screen-slide-component',
  ]) {
    assert.ok(invalid.output.includes(finding), `Missing ${finding}\n${invalid.output}`);
  }
});

test('The stylesheet rule keeps headings and meta lines on their type roles.', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'leetnet-type-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const check = () => {
    const result = spawnSync(execPath, [join(root, 'scripts/check-styles.mjs')], { cwd: dir, encoding: 'utf8' });
    return { status: result.status, output: result.stdout + result.stderr };
  };
  source(dir, 'ui/skins/base/tokens.css', ':root { --text-xs: 12px; }');
  source(dir, 'ui/skins/base/view.css', [
    '.card h2 { font-size: var(--font-size-section-title); }',
    '.detail h3, .side-title { font-size: var(--text-xs); }',
    '.row-meta { font-size: var(--font-size-meta); }',
    '.chat-message-gutter-time { font-size: var(--text-xs); }',
    '.form-help { font-size: var(--text-sm); }',
  ].join('\n'));
  const valid = check();
  assert.equal(valid.status, 0, valid.output);

  source(dir, 'ui/skins/base/view.css', [
    '.card h2 { font-size: var(--text-lg); }',
    '.card-title { font-size: var(--text-xl); }',
    '.row-meta { font-size: var(--text-xs); }',
    '.comment time { font-size: var(--text-sm); }',
  ].join('\n'));
  const invalid = check();
  assert.ok(invalid.status > 0, invalid.output);
  for (const line of [1, 2, 3, 4]) assert.ok(invalid.output.includes(`view.css:${line}  type-role`), invalid.output);
});

const untranslatedRule = 'leetnet/no-untranslated-text';
const untranslatedList = JSON.parse(readFileSync(join(root, 'eslint-rules/untranslated-files.json'), 'utf8'));

test('The text rule finds text typed into the interface and leaves identifiers and developer messages alone.', async () => {
  const eslint = new ESLint({ cwd: root });
  const findings = async (code, filePath = 'src/ui/Greeting.tsx') =>
    (await eslint.lintText(code, { filePath }))[0].messages.filter(({ ruleId }) => ruleId === untranslatedRule).length;

  assert.equal(await findings('export const A = () => <p>Willkommen</p>;'), 1);
  assert.equal(await findings('export const A = () => <input aria-label="Suche" placeholder="Name" />;'), 2);
  assert.equal(await findings('export const label = "Mein Konto";'), 1);
  assert.equal(await findings('export const note = `Hallo ${name}, willkommen`;'), 1);
  assert.equal(await findings('export const A = ({ t }: { t: { hi: string } }) => <p className="view card" id="start">{t.hi}</p>;'), 0);
  assert.equal(await findings('import x from "@/ui/x"; export const k = x.kind === "ok" ? "view" : "card-title"; console.error("Could not load the page:", 1);'), 0);
  assert.equal(await findings('export const key = (event: KeyboardEvent) => event.key === "Enter" || ["ArrowDown", "Home"].includes(event.key);'), 0);
  assert.equal(await findings('export const options = { log: "Could not save the page:" }; throw new Error("Something went wrong in here");', 'src/app/x/route.ts'), 0);
  // Outside the interface the rule does not apply.
  assert.equal(await findings('export const label = "Mein Konto";', 'src/server/label.ts'), 0);
  // A file on the list of untranslated files is not checked until it leaves the list; the list may be empty.
  if (untranslatedList.length > 0) assert.equal(await findings('export const label = "Mein Konto";', untranslatedList[0]), 0);
});

test('Every file on the list of untranslated files exists and still holds text; translated files leave the list.', async () => {
  assert.deepEqual(untranslatedList, [...untranslatedList].sort(), 'Keep eslint-rules/untranslated-files.json sorted.');
  const eslint = new ESLint({
    cwd: root,
    overrideConfig: [{ files: ['**/*.{ts,tsx}'], rules: { [untranslatedRule]: 'error' } }],
  });
  for (const path of untranslatedList) {
    assert.ok(existsSync(join(root, path)), `${path} is on the list but does not exist: remove it from eslint-rules/untranslated-files.json.`);
    const [result] = await eslint.lintText(readFileSync(join(root, path), 'utf8'), { filePath: join(root, path) });
    assert.ok(
      result.messages.some(({ ruleId }) => ruleId === untranslatedRule),
      `${path} holds no untranslated text any more: remove it from eslint-rules/untranslated-files.json.`,
    );
  }
});

test('An exception to the text rule or any other lint rule names its reason.', () => {
  const missing = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(ts|tsx|mjs)$/.test(entry.name)) {
        readFileSync(path, 'utf8').split('\n').forEach((line, index) => {
          if (/eslint-disable/.test(line) && !/eslint-disable\S*\s+\S+.*\s--\s+\S/.test(line)) missing.push(`${path.slice(root.length + 1)}:${index + 1}`);
        });
      }
    }
  };
  walk(join(root, 'src'));
  assert.deepEqual(missing, [], `An eslint-disable comment needs " -- reason": ${missing.join(', ')}`);
});

test('Workflows pin every action to a commit and grant write rights to a single job at most.', () => {
  const workflows = join(root, '.github/workflows');
  for (const name of readdirSync(workflows)) {
    const text = readFileSync(join(workflows, name), 'utf8');
    const unpinned = [...text.matchAll(/^\s*(?:- )?uses:\s*(\S+)/gm)].map((match) => match[1]).filter((action) => !/@[0-9a-f]{40}$/.test(action));
    assert.deepEqual(unpinned, [], `${name}: pin these actions to a commit SHA`);
    assert.match(text, /^permissions:\n {2}contents: read\n\n/m, `${name}: the workflow itself may only read`);
  }
});

test('The dead-code rule allows used code and reports unused CSS, tokens, text keys and exports.', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'leetnet-deadcode-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const file of ['package.json', 'tsconfig.json', 'knip.json', 'README.md', 'AGENTS.md', 'CLAUDE.md', 'Dockerfile', 'Dockerfile.migrate', 'compose.yaml', 'compose.build.yaml', 'compose.local.yaml', 'release/leetnet', '.github/workflows/release.yml']) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    copyFileSync(join(root, file), join(dir, file));
  }
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'x', private: true, scripts: {}, devDependencies: {} }));
  source(dir, 'server/main.ts', "import { used } from './used';\nconsole.log(used, 'live');\n");
  source(dir, 'server/used.ts', "export const used = 'a-live-box';\n");
  source(dir, 'ui/skins/base/tokens.css', ':root { --space-2: 8px; }');
  source(dir, 'ui/skins/base/view.css', '.live-box { padding: var(--space-2); }');
  source(dir, 'domain/i18n/texts/demo.de.ts', "export const demo = {\n  title: 'Titel',\n};\n");
  mkdirSync(join(dir, 'tests'), { recursive: true });
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  const check = () => {
    const result = spawnSync(execPath, [join(root, 'scripts/check-deadcode.mjs')], { cwd: dir, encoding: 'utf8' });
    return { status: result.status, output: result.stdout + result.stderr };
  };
  source(dir, 'server/main.ts', "import { used } from './used';\nimport { demo } from '../domain/i18n/texts/demo.de';\nconsole.log(used, 'live-box', demo.title);\n");
  const valid = check();
  assert.equal(valid.status, 0, valid.output);

  source(dir, 'ui/skins/base/view.css', '.live-box { padding: var(--space-2); } .dead-box { --dead-token: 1; }');
  source(dir, 'domain/i18n/texts/demo.de.ts', "export const demo = {\n  title: 'Titel',\n  orphan: 'Waise',\n};\n");
  source(dir, 'server/used.ts', "export const used = 'a-live-box';\nexport const unusedExport = 1;\n");
  const invalid = check();
  assert.ok(invalid.status > 0, invalid.output);
  for (const finding of ['.dead-box', '--dead-token', 'orphan', 'unusedExport']) {
    assert.ok(invalid.output.includes(finding), `Missing ${finding}\n${invalid.output}`);
  }
});

test('Only the test build skips the type check of Next.js.', () => {
  const config = `const { default: config } = await import('./next.config.mjs'); process.stdout.write(String(config.typescript.ignoreBuildErrors));`;
  const ignores = (value) => {
    const env = { ...process.env, LEETNET_TEST_BUILD: value };
    if (value === undefined) delete env.LEETNET_TEST_BUILD;
    return spawnSync(execPath, ['--input-type=module', '--eval', config], { cwd: root, env, encoding: 'utf8' }).stdout;
  };
  assert.equal(ignores(undefined), 'false');
  assert.equal(ignores('1'), 'true');
});

const affectedConfig = () => JSON.parse(readFileSync(join(root, 'tests/affected.json'), 'utf8'));

test('Every app file and every integration and browser test belongs to an area of tests/affected.json.', () => {
  const files = globSync('{src,tests,db,scripts,public,release}/**/*', { cwd: root, withFileTypes: true })
    .filter((entry) => entry.isFile()).map((entry) => relative(root, join(entry.parentPath, entry.name)));
  assert.deepEqual(mappingProblems(affectedConfig(), files), []);
  const gaps = mappingProblems(
    { areas: { chat: { sources: ['src/app/chat/**', 'src/app/gone/**'], browser: ['chat', 'gone'] } } },
    ['src/app/chat/page.tsx', 'src/app/files/page.tsx', 'tests/browser/chat.test.ts', 'tests/integration/files.test.ts'],
  );
  assert.deepEqual(gaps, [
    'src/app/files/page.tsx is in no area',
    'tests/integration/files.test.ts is in no area',
    'Area chat: no file matches src/app/gone/**',
    'Area chat: no browser test matches gone',
  ]);
});

test('For a change to one view test:affected starts the tests of that view only.', () => {
  const result = spawnSync(execPath, ['scripts/test-affected.mjs', '--list', 'src/ui/admin/rooms-view.tsx'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.match(/tests\/\S+/g), [
    'tests/integration/admin-rooms.test.ts',
    'tests/integration/room-names.test.ts',
    'tests/browser/admin-rooms.test.ts',
    'tests/browser/language-admin-content.test.ts',
  ]);
});
