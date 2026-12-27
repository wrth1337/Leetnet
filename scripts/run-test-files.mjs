// Runs the test files in the given order. `node --test` sorts them by name, and a slow file that starts late
// keeps the whole run waiting. Called by scripts/run-tests.mjs.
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
    conditions: { type: 'string', multiple: true, default: [] },
  },
});
const reporter = reporters[values.reporter];
if (!reporter) throw new Error(`Unknown test reporter "${values.reporter}".`);

const events = run({
  files: positionals.map((file) => resolve(file)),
  concurrency: values.concurrency ? Number(values.concurrency) : true,
  execArgv: [...values.conditions.map((condition) => `--conditions=${condition}`), '--import', 'tsx'],
});
// As with `node --test`, a failing todo test does not fail the run.
events.on('test:fail', ({ todo }) => { if (todo === undefined || todo === false) process.exitCode = 1; });

const output = events.pipe(new PassThrough({ objectMode: true })).compose(reporter);
output.pipe(process.stdout);
const times = createWriteStream(values.times);
events.pipe(new PassThrough({ objectMode: true })).compose(timingReporter).pipe(times);
// Times that cannot be written never fail a run.
await finished(times).catch((error) => process.stderr.write(`The times could not be written: ${error.message}\n`));
