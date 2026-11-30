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

test('Gültige Modulgrenzen bestehen. Verbotene Abhängigkeiten und Zyklen schlagen fehl.', (t) => {
  const dir = project(t);
  source(dir, 'domain/access.ts', 'export const read = true;');
  source(dir, 'server/access.ts', 'export { read } from "@/domain/access";');
  source(dir, 'ui/label.ts', 'export const label = "Lesen";');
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
    'ui-ohne-serverzugriff', 'fachregeln-bleiben-unabhaengig',
    'server-ohne-oberflaeche', 'node-module-bleiben-serverseitig', 'keine-importzyklen',
  ]) {
    assert.ok(invalid.output.includes(rule), `Fehlende Meldung ${rule}\n${invalid.output}`);
  }
});

test('Die Projekt-Typprüfung entdeckt einen unbehandelten optionalen Wert.', (t) => {
  const dir = project(t);
  source(dir, 'domain/name.ts', 'export const display = (name?: string) => name?.trim();');
  const valid = run(dir, 'typecheck');
  assert.equal(valid.status, 0, valid.output);

  source(dir, 'domain/name.ts', 'export const display = (name?: string) => name.trim();');
  const invalid = run(dir, 'typecheck');
  assert.ok(invalid.status > 0, invalid.output);
  assert.match(invalid.output, /name\.ts.*TS18048/);
});

test('Die Frontend-Konfiguration meldet bedingt aufgerufene React-Hooks.', async () => {
  const eslint = new ESLint({ cwd: root });
  const [result] = await eslint.lintText(
    'import { useState } from "react"; export function Form({ show }: { show: boolean }) { if (show) useState(0); return null; }',
    { filePath: 'src/ui/Form.tsx' },
  );
  assert.ok(result.messages.some(({ ruleId }) => ruleId === 'react-hooks/rules-of-hooks'));
});
