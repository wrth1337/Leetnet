import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execPath } from 'node:process';
import test from 'node:test';
import { ESLint } from 'eslint';

const root = dirname(import.meta.dirname);

function project(t) {
  const dir = mkdtempSync(join(tmpdir(), 'lantern-harness-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const file of ['package.json', 'tsconfig.json', '.dependency-cruiser.cjs']) {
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
  const dir = mkdtempSync(join(tmpdir(), 'lantern-styles-'));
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
