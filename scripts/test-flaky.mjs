// Finds tests that fail now and then (`npm run test:flaky`, docs/development.md): runs a suite several times
// with its normal concurrency, or lists what failed in the runs recorded under .cache/test-timing/.
import { error, log } from 'node:console';
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { flakyReport, readSummaries } from './test-timing.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = fileURLToPath(new URL('../.cache/test-timing/', import.meta.url));
const [suite, count = '5', ...rest] = process.argv.slice(2);

if (suite === 'report') {
  log(flakyReport(readSummaries(directory)));
} else if (!['unit', 'integration', 'browser', 'system'].includes(suite) || !/^[1-9]\d*$/.test(count) || rest.length) {
  error('Usage: npm run test:flaky -- <unit|integration|browser|system> [runs] | report');
  process.exitCode = 1;
} else {
  const summaries = [];
  const broken = [];
  for (let round = 1; round <= Number(count); round++) {
    log(`\nRun ${round} of ${count} of the ${suite} tests.`);
    const before = new Set(readSummaries(directory).map(({ name }) => name));
    const { status, signal } = spawnSync(process.execPath, ['scripts/run-tests.mjs', suite], { cwd: root, stdio: 'inherit' });
    if (signal || status === 130) {
      process.exitCode = 130;
      break;
    }
    // Read after every run: older summaries of a suite are dropped.
    const recorded = readSummaries(directory).filter((summary) => !before.has(summary.name) && summary.suite === suite);
    summaries.push(...recorded);
    if (status !== 0) {
      process.exitCode = 1;
      // For example the build failed: no test file says why.
      if (recorded.every((summary) => summary.files.every((file) => file.passed))) broken.push(round);
    }
  }
  log(`\n${flakyReport(summaries)}`);
  if (broken.length) log(`Runs that failed outside of a test file: ${broken.join(', ')}. See their output above.`);
}
