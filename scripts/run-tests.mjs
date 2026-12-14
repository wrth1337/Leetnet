import { error, log } from 'node:console';
import { spawnSync } from 'node:child_process';
import { copyFileSync, globSync, rmSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { createRunId, handleInterrupts, prepareTestEnvironment, removeAbandonedRuns, removeRun, run } from './test-environment.mjs';

const suites = ['unit', 'integration', 'browser', 'system'];
const [suite, ...requested] = process.argv.slice(2);
// Not a suite: takes the pictures for the ui-review agent in the same environment; its arguments are views.
const capture = suite === 'screenshots';
// Nor this: takes the pictures of the documentation under docs/screenshots/.
const documentation = suite === 'docs-screenshots';
// Not a suite either: measures the app against a large database (see docs/performance.md).
const measure = suite === 'perf' || suite === 'perf-load' || suite === 'check-perf';
if (!capture && !documentation && !measure && !suites.includes(suite)) {
  error(`Usage: node scripts/run-tests.mjs <${suites.join('|')}> [test files or patterns...]`);
  process.exit(1);
}
if (capture && requested.length === 0) {
  error('Usage: npm run ui:screenshots -- [admin:|participant:|visitor:]/path[>>button name]...');
  process.exit(1);
}

const root = fileURLToPath(new URL('../', import.meta.url));
const all = measure || documentation ? [] : globSync(`tests/${suite}/**/*.test.{ts,tsx,js,mjs,cjs}`, { cwd: root }).sort();
// A requested name may be a pattern such as tests/browser/chat*.test.ts, whether or not the shell expanded it.
// A pattern without a match stays in the list and is reported as unknown.
function expand(request) {
  const path = relative(root, resolve(request));
  const matches = path.includes('*') ? globSync(path, { cwd: root }).sort() : [];
  return matches.length ? matches : [path];
}
const files = requested.length && !capture ? [...new Set(requested.flatMap(expand))] : all;
const unknown = files.filter((file) => !all.includes(file));
if (!capture && !documentation && !measure && (files.length === 0 || unknown.length)) {
  error(unknown.length ? `Not a ${suite} test: ${unknown.join(', ')}` : `No ${suite} tests found.`);
  process.exit(1);
}

// LEETNET_TEST_REPORTER=dot keeps agent output short; failures are still reported in full.
const reporter = process.env.LEETNET_TEST_REPORTER ? [`--test-reporter=${process.env.LEETNET_TEST_REPORTER}`] : [];
const conditions = suite === 'unit' ? [] : ['--conditions=react-server'];

// Number of test files running at once. System tests each start a whole installation.
function concurrency() {
  const configured = process.env.LEETNET_TEST_CONCURRENCY;
  if (configured !== undefined) {
    if (!/^[1-9]\d*$/.test(configured)) throw new Error('LEETNET_TEST_CONCURRENCY must be a positive number.');
    return Number(configured);
  }
  const limit = suite === 'system' ? 2 : 6;
  return Math.max(1, Math.min(limit, Math.floor(availableParallelism() / 2)));
}

// Measures and compares with the budgets (tests/perf/check.ts). A time or memory value above its budget is measured
// again, at most three times in all. Every measurement starts from a fresh database.
async function checkPerformance(measureOnce) {
  const latest = resolve(root, '.cache/perf/result.json');
  const results = [];
  let status = 2;
  while (status === 2) {
    rmSync(latest, { force: true });
    await measureOnce();
    results.push(resolve(root, `.cache/perf/result-${results.length + 1}.json`));
    copyFileSync(latest, results.at(-1));
    status = spawnSync(process.execPath, ['--import', 'tsx', 'tests/perf/check.ts', ...results], { cwd: root, stdio: 'inherit' }).status;
  }
  if (status !== 0) process.exitCode = 1;
}

const usesDocker = suite !== 'unit';
const interrupted = handleInterrupts();
const runId = createRunId();
try {
  const parallel = usesDocker ? [`--test-concurrency=${measure ? 1 : concurrency()}`] : [];
  let env = process.env;
  if (usesDocker) {
    await removeAbandonedRuns();
    env = { ...env, LEETNET_TEST_RUN: runId };
    if (suite !== 'system') env = { ...env, ...await prepareTestEnvironment(root, runId) };
  }
  if (capture) env = { ...env, LEETNET_UI_VIEWS: JSON.stringify(requested) };
  const targets = capture ? ['tests/ui-review/capture.ts'] : documentation ? ['tests/docs-screenshots/capture.ts'] : measure ? [suite === 'perf-load' ? 'tests/perf/load.ts' : 'tests/perf/measure.ts'] : files;
  const test = () => run(process.execPath, [...conditions, '--import', 'tsx', '--test', ...parallel, ...reporter, ...targets], { cwd: root, env });
  if (suite === 'check-perf') await checkPerformance(test);
  else await test();
  if (capture) log('Screenshots and their list: .cache/ui-review/index.md');
  if (documentation) log('Screenshots of the documentation: docs/screenshots/');
} catch (failure) {
  // The test runner has already printed its own report.
  if (!interrupted() && !failure.message.includes(' --test ')) error(failure.message);
  process.exitCode = 1;
} finally {
  if (usesDocker) await removeRun(runId);
  if (interrupted()) {
    error(`Interrupted by ${interrupted()}; test containers and databases were removed.`);
    process.exitCode = 130;
  }
}
