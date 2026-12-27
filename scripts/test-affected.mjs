// Runs the tests the uncommitted changes need: npm run test:affected [-- --list] [files...]
// Named files stand for the changes, to ask what a change to them would run.
import { error, log } from 'node:console';
import { spawnSync } from 'node:child_process';
import { existsSync, globSync, readFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { cruise } from 'dependency-cruiser';
import extractTsConfig from 'dependency-cruiser/config-utl/extract-ts-config';
import { changedTextKeys, selectTests, textConsumers } from './affected-selection.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);

function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout;
}
const lines = (text) => text.split('\0').filter(Boolean);

async function importGraph() {
  const { output } = await cruise(['src', 'tests', 'scripts'], {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)\\.(next|cache)/' },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
  }, undefined, { tsConfig: extractTsConfig('tsconfig.json') });
  return new Map(output.modules.map((module) => [module.source, module.dependencies.map((used) => used.resolved)]));
}

const dependencyFields = ['dependencies', 'devDependencies', 'optionalDependencies', 'overrides', 'imports'];
function dependenciesChanged() {
  const before = JSON.parse(git('show', 'HEAD:package.json'));
  const now = JSON.parse(readFileSync('package.json', 'utf8'));
  return dependencyFields.some((field) => !isDeepStrictEqual(before[field], now[field]));
}

const args = process.argv.slice(2);
const listOnly = args.includes('--list');
const named = args.filter((arg) => arg !== '--list');
const changed = named.length ? named : [...new Set([
  // A renamed file counts as removed and added.
  ...lines(git('diff', '--name-only', '--no-renames', '-z', 'HEAD')),
  ...lines(git('ls-files', '--others', '--exclude-standard', '-z')),
])];

const graph = await importGraph();
const sources = new Map(globSync('src/**/*.{ts,tsx}').map((file) => [file, readFileSync(file, 'utf8')]));
const selection = selectTests({
  changes: changed.map((path) => ({ path, deleted: !existsSync(path) })),
  graph,
  tests: globSync('tests/{unit,integration,browser,system}/**/*.test.{ts,tsx,js,mjs,cjs}').sort(),
  config: JSON.parse(readFileSync('tests/affected.json', 'utf8')),
  consumersOf: (path) => {
    const name = /(\w+)\.(?:de|en)\.ts$/.exec(path)[1];
    // A file named on the command line, or a new one, has no diff: then every reader of the module counts.
    const keys = named.length ? [] : changedTextKeys(git('diff', '-U0', 'HEAD', '--', path));
    return textConsumers(name, keys, sources, graph);
  },
  dependenciesChanged: changed.includes('package.json') && dependenciesChanged(),
});

log(`${changed.length} changed ${changed.length === 1 ? 'file' : 'files'}.`);
if (selection.length === 0) log('No tests are affected.');
for (const { suite, all, files } of selection) {
  if (all) log(`${suite}: the whole suite (${all})`);
  else log(`${suite}: ${files.length} ${files.length === 1 ? 'file' : 'files'}\n  ${files.join('\n  ')}`);
}

if (!listOnly) {
  const failed = [];
  for (const { suite, all, files } of selection) {
    log(`\n> ${suite}`);
    const result = spawnSync(process.execPath, ['scripts/run-tests.mjs', suite, ...(all ? [] : files)], { stdio: 'inherit' });
    // An interrupt ends the whole run, not only the current suite.
    if (result.signal || result.status === 130) process.exit(130);
    if (result.status !== 0) failed.push(suite);
  }
  if (failed.length) {
    error(`\nFailed: ${failed.join(', ')}. Run only the failed files again with npm run test:<suite> -- <file>.`);
    process.exitCode = 1;
  }
}
