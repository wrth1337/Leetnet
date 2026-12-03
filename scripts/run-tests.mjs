import { error } from 'node:console';
import { globSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { createRunId, handleInterrupts, prepareTestEnvironment, removeAbandonedRuns, removeRun, run } from './test-environment.mjs';

const suites = ['unit', 'integration', 'browser', 'system'];
const [suite, ...requested] = process.argv.slice(2);
if (!suites.includes(suite)) {
  error(`Usage: node scripts/run-tests.mjs <${suites.join('|')}> [test files...]`);
  process.exit(1);
}

const root = fileURLToPath(new URL('../', import.meta.url));
const all = globSync(`tests/${suite}/**/*.test.{ts,tsx,js,mjs,cjs}`, { cwd: root }).sort();
const files = requested.length ? requested.map((file) => relative(root, resolve(file))) : all;
const unknown = files.filter((file) => !all.includes(file));
if (files.length === 0 || unknown.length) {
  error(unknown.length ? `Not a ${suite} test: ${unknown.join(', ')}` : `No ${suite} tests found.`);
  process.exit(1);
}

// LANTERN_TEST_REPORTER=dot keeps agent output short; failures are still reported in full.
const reporter = process.env.LANTERN_TEST_REPORTER ? [`--test-reporter=${process.env.LANTERN_TEST_REPORTER}`] : [];
const conditions = suite === 'unit' ? [] : ['--conditions=react-server'];

// Number of test files running at once. System tests each start a whole installation.
function concurrency() {
  const configured = process.env.LANTERN_TEST_CONCURRENCY;
  if (configured !== undefined) {
    if (!/^[1-9]\d*$/.test(configured)) throw new Error('LANTERN_TEST_CONCURRENCY must be a positive number.');
    return Number(configured);
  }
  const limit = suite === 'system' ? 2 : 6;
  return Math.max(1, Math.min(limit, Math.floor(availableParallelism() / 2)));
}

const usesDocker = suite !== 'unit';
const interrupted = handleInterrupts();
const runId = createRunId();
try {
  const parallel = usesDocker ? [`--test-concurrency=${concurrency()}`] : [];
  let env = process.env;
  if (usesDocker) {
    await removeAbandonedRuns();
    env = { ...env, LANTERN_TEST_RUN: runId };
    if (suite !== 'system') env = { ...env, ...await prepareTestEnvironment(root, runId) };
  }
  await run(process.execPath, [...conditions, '--import', 'tsx', '--test', ...parallel, ...reporter, ...files], { cwd: root, env });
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
