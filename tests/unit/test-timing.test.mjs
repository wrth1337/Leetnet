import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { flakyReport, readFileTimes, report, saveSummary, slowestFirst, summarize } from '../../scripts/test-timing.mjs';

const directory = (t) => {
  const path = mkdtempSync(join(tmpdir(), 'leetnet-timing-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
};

const run = (files, changes = {}) => summarize({
  suite: 'browser', startedAt: new Date('2026-12-27T10:00:00Z'), totalMs: 90_000, concurrency: 6,
  build: { ms: 40_000, cached: false }, databaseMs: 5_000, files, ...changes,
});

test('The summary sorts by duration, adds the files up and lists the 15 slowest, with failures marked.', () => {
  const files = Array.from({ length: 20 }, (_, index) => ({ file: `tests/browser/f${index}.test.ts`, ms: (index + 1) * 1000, passed: index !== 19 }));
  const summary = run(files);
  assert.equal(summary.filesSeconds, 210);
  assert.equal(summary.files.length, 20);
  assert.equal(summary.files[0].file, 'tests/browser/f19.test.ts');
  const text = report(summary);
  assert.match(text, /browser: 90 s in total, build 40 s, database 5 s, 20 files with 210 s together, 6 at once/);
  assert.match(text, /20 s {2}tests\/browser\/f19\.test\.ts {2}\(failed\)/);
  assert.match(text, /f5\.test\.ts/);
  assert.doesNotMatch(text, /f4\.test\.ts/);
});

test('A run without Docker or without files still has a summary.', () => {
  const summary = run([], { suite: 'unit', concurrency: undefined, build: undefined, databaseMs: undefined });
  assert.equal(summary.build, null);
  assert.equal(summary.databaseSeconds, null);
  assert.equal(report(summary), '\nTimes of unit: 90 s in total, 0 files with 0 s together.');
});

test('Only the 20 newest summaries of a suite are kept.', (t) => {
  const path = directory(t);
  writeFileSync(join(path, 'leftover.jsonl'), '');
  saveSummary(path, run([], { suite: 'unit', startedAt: new Date(Date.UTC(2025, 0, 1)) }));
  for (let day = 1; day <= 22; day++) saveSummary(path, run([], { startedAt: new Date(Date.UTC(2026, 0, day)) }));
  const kept = readdirSync(path).filter((name) => name.endsWith('-browser.json')).sort();
  assert.ok(readdirSync(path).some((name) => name.endsWith('-unit.json')));
  assert.equal(kept.length, 20);
  assert.match(kept[0], /^2026-01-03T/);
  assert.ok(readdirSync(path).includes('leftover.jsonl'));
});

test('The reporter records every test file once, a failing one too.', (t) => {
  const path = directory(t);
  writeFileSync(join(path, 'ok.test.mjs'), "import test from 'node:test';\ntest('ok', () => {});\n");
  writeFileSync(join(path, 'broken.test.mjs'), "import test from 'node:test';\ntest('broken', () => { throw new Error('no'); });\n");
  const times = join(path, 'times.jsonl');
  const reporter = fileURLToPath(new URL('../../scripts/test-timing.mjs', import.meta.url));
  const env = { ...process.env };
  // Set inside a test run; the nested runner would report to its parent instead.
  delete env.NODE_TEST_CONTEXT;
  spawnSync(process.execPath, ['--test', `--test-reporter=${reporter}`, `--test-reporter-destination=${times}`, 'ok.test.mjs', 'broken.test.mjs'], { cwd: path, env });
  const files = readFileTimes(times).sort((a, b) => a.file.localeCompare(b.file));
  assert.deepEqual(files.map(({ file, passed }) => [file, passed]), [['broken.test.mjs', false], ['ok.test.mjs', true]]);
  assert.ok(files.every((file) => file.ms > 0));
  assert.deepEqual(files.map((file) => file.failures), [[{ test: 'broken', message: 'no' }], undefined]);
});

test('The runner fails like node --test and not because of the times.', (t) => {
  const path = directory(t);
  const file = (name, body) => writeFileSync(join(path, name), `import test from 'node:test';\n${body}\n`);
  file('ok.test.mjs', "test('ok', () => {});");
  file('todo.test.mjs', "test('later', { todo: true }, () => { throw new Error('no'); });");
  file('broken.test.mjs', "test('broken', () => { throw new Error('no'); });");
  file('unloadable.test.mjs', "import './missing.mjs';");
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const runner = fileURLToPath(new URL('../../scripts/run-test-files.mjs', import.meta.url));
  // The runner loads tsx for its test files, which is found from the project only.
  const status = (name, times = join(path, 'times.jsonl')) => spawnSync(process.execPath,
    [runner, '--reporter=dot', `--times=${times}`, join(path, name)], { cwd: fileURLToPath(new URL('../../', import.meta.url)), env }).status;
  assert.equal(status('ok.test.mjs'), 0);
  assert.equal(status('todo.test.mjs'), 0);
  assert.equal(status('broken.test.mjs'), 1);
  assert.equal(status('unloadable.test.mjs'), 1);
  assert.equal(status('ok.test.mjs', join(path, 'no-such-directory', 'times.jsonl')), 0);
});

test('Files start in the order of their last measured time, unmeasured ones first.', (t) => {
  const path = directory(t);
  const files = ['a', 'b', 'c', 'd'];
  assert.deepEqual(slowestFirst(join(path, 'none'), 'browser', files), files);
  const times = (day, entries) => saveSummary(path, run(entries.map(([file, ms]) => ({ file, ms, passed: true })), { startedAt: new Date(Date.UTC(2026, 0, day)) }));
  times(1, [['a', 1000], ['b', 9000], ['c', 5000]]);
  times(2, [['a', 7000]]);
  writeFileSync(join(path, '2026-01-03T00-00-00-000Z-browser.json'), 'not json');
  assert.deepEqual(slowestFirst(path, 'browser', files), ['d', 'b', 'a', 'c']);
  assert.deepEqual(slowestFirst(path, 'integration', files), files);
});

test('The reporter names failed subtests once, not their parent, and a file that cannot be loaded as a whole.', (t) => {
  const path = directory(t);
  writeFileSync(join(path, 'nested.test.mjs'), "import test from 'node:test';\ntest('parent', async (t) => { await t.test('child', () => { throw new Error('first\\nsecond'); }); });\ntest('later', { todo: true }, () => { throw new Error('no'); });\n");
  writeFileSync(join(path, 'unloadable.test.mjs'), "import './missing.mjs';\n");
  const times = join(path, 'times.jsonl');
  const reporter = fileURLToPath(new URL('../../scripts/test-timing.mjs', import.meta.url));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  spawnSync(process.execPath, ['--test', `--test-reporter=${reporter}`, `--test-reporter-destination=${times}`, 'nested.test.mjs', 'unloadable.test.mjs'], { cwd: path, env });
  const [nested, unloadable] = readFileTimes(times).sort((a, b) => a.file.localeCompare(b.file));
  assert.deepEqual(nested.failures, [{ test: 'child', message: 'first' }]);
  assert.deepEqual(unloadable.failures.map((failure) => failure.test), ['(whole file)']);
});

test('The flaky report counts the failures of a test over the runs of its file, the most frequent first.', () => {
  const failing = (test, message) => ({ file: 'a.test.ts', ms: 1, passed: false, failures: [{ test, message }] });
  const passing = (file) => ({ file, ms: 1, passed: true });
  const summaries = [
    run([failing('slow', 'old message'), passing('b.test.ts')]),
    run([failing('slow', 'new message')]),
    run([passing('a.test.ts'), { file: 'b.test.ts', ms: 1, passed: false }]),
  ];
  assert.equal(flakyReport(summaries), [
    'Failures in 3 recorded runs (failed/runs of the file):',
    '  2/3  a.test.ts › slow', '        new message',
    '  1/2  b.test.ts › (not recorded)',
  ].join('\n'));
  assert.equal(flakyReport([run([passing('a.test.ts')])]), 'No failures in 1 recorded runs.');
});

test('A file that runs alone starts after all others have finished.', (t) => {
  const path = directory(t);
  const marker = join(path, 'finished');
  writeFileSync(join(path, 'slow.test.mjs'), `import { writeFileSync } from 'node:fs';\nimport test from 'node:test';\ntest('slow', async () => { await new Promise((done) => setTimeout(done, 1000)); writeFileSync(${JSON.stringify(marker)}, ''); });\n`);
  writeFileSync(join(path, 'alone.test.mjs'), `import assert from 'node:assert/strict';\nimport { existsSync } from 'node:fs';\nimport test from 'node:test';\ntest('alone', () => assert.ok(existsSync(${JSON.stringify(marker)})));\n`);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const runner = fileURLToPath(new URL('../../scripts/run-test-files.mjs', import.meta.url));
  const times = join(path, 'times.jsonl');
  const { status, stdout } = spawnSync(process.execPath,
    [runner, '--reporter=dot', '--concurrency=2', `--times=${times}`, `--alone=${join(path, 'alone.test.mjs')}`, join(path, 'alone.test.mjs'), join(path, 'slow.test.mjs')],
    { cwd: fileURLToPath(new URL('../../', import.meta.url)), env, encoding: 'utf8' });
  assert.equal(status, 0, stdout);
  assert.equal(readFileTimes(times).length, 2);
});
