// Runs the test files in the given order. `node --test` sorts them by name, and a slow file that starts late
// keeps the whole run waiting. Files named with --alone run one at a time after all the others. Called by
// scripts/run-tests.mjs.
import { createWriteStream } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { PassThrough } from 'node:stream';
import { finished } from 'node:stream/promises';
import { run } from 'node:test';
import * as reporters from 'node:test/reporters';
import { parseArgs } from 'node:util';
import timingReporter from './test-timing.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    concurrency: { type: 'string' },
    reporter: { type: 'string', default: 'spec' },
    times: { type: 'string' },
    alone: { type: 'string', multiple: true, default: [] },
    conditions: { type: 'string', multiple: true, default: [] },
  },
});
const reporter = reporters[values.reporter];
if (!reporter) throw new Error(`Unknown test reporter "${values.reporter}".`);

const events = new PassThrough({ objectMode: true });
const output = events.pipe(new PassThrough({ objectMode: true })).compose(reporter);
output.pipe(process.stdout);
const times = createWriteStream(values.times);
events.pipe(new PassThrough({ objectMode: true })).compose(timingReporter).pipe(times);
// Times that cannot be written never fail a run. Listens before the tests start, as opening the file can fail at once.
const written = finished(times).catch((error) => process.stderr.write(`The times could not be written: ${error.message}\n`));

const alone = new Set(values.alone.map((file) => resolve(file)));
const files = positionals.map((file) => resolve(file));
const batches = [
  [files.filter((file) => !alone.has(file)), values.concurrency ? Number(values.concurrency) : true],
  [files.filter((file) => alone.has(file)), 1],
];
for (const [batch, concurrency] of batches) {
  if (!batch.length) continue;
  const tests = run({
    files: batch,
    concurrency,
    execArgv: [...values.conditions.map((condition) => `--conditions=${condition}`), '--import', 'tsx'],
  });
  // As with `node --test`, a failing todo test does not fail the run.
  tests.on('test:fail', ({ todo }) => { if (todo === undefined || todo === false) process.exitCode = 1; });
  tests.pipe(events, { end: false });
  await finished(tests);
}
events.end();
await written;
