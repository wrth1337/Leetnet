// Times of a test run: how long the production build, the template database and every test file took.
// The default export is a `node --test` reporter that writes one JSON line per finished test file, with the name
// and first error line of every failed test; scripts/run-tests.mjs turns them into one summary per run under
// .cache/test-timing/.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { join, relative, resolve } from 'node:path';
import process from 'node:process';

const KEPT_SUMMARIES = 20;
const SLOWEST = 15;

// The event of a test file itself, unlike its tests, is named after the file. Its duration includes starting
// the process and loading the modules.
export default async function* timingReporter(source) {
  // The tests of a file finish before the file itself.
  const failed = new Map();
  for await (const { type, data } of source) {
    if (type !== 'test:complete') continue;
    const whole = data.nesting === 0 && resolve(data.name) === data.file;
    const { passed, error } = data.details;
    // A parent that only failed because of a subtest is not listed; a todo test does not fail the run.
    const counts = !passed && (data.todo === undefined || data.todo === false) && error?.failureType !== 'subtestsFailed';
    const failures = failed.get(data.file) ?? [];
    // A file that broke without a failing test of its own is listed as a whole.
    if (counts && (!whole || !failures.length)) failures.push({ test: whole ? '(whole file)' : data.name, message: firstLine(error) });
    failed.set(data.file, failures);
    if (!whole) continue;
    failed.delete(data.file);
    yield `${JSON.stringify({ file: relative(process.cwd(), data.file), ms: data.details.duration_ms, passed, ...(failures.length && { failures }) })}\n`;
  }
}

const firstLine = (error) => String(error?.cause?.message ?? error?.cause ?? error?.message ?? error).split('\n').find((line) => line.trim())?.trim().slice(0, 300) ?? '';

// The files of a suite, those that took longest in earlier runs first and unmeasured ones before them.
export function slowestFirst(directory, suite, files) {
  const known = new Map();
  const names = existsSync(directory) ? readdirSync(directory).filter((name) => name.endsWith(`-${suite}.json`)).sort() : [];
  // Newer summaries come later and win.
  for (const name of names) {
    try {
      for (const { file, seconds } of JSON.parse(readFileSync(join(directory, name), 'utf8')).files) known.set(file, seconds);
    } catch {
      // A damaged summary only costs the better order.
    }
  }
  const of = (file) => known.get(file) ?? Number.MAX_VALUE;
  return [...files].sort((a, b) => of(b) - of(a));
}

export const readFileTimes = (path) => readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));

const seconds = (ms) => Math.round(ms / 100) / 10;

export function summarize({ suite, startedAt, totalMs, concurrency, build, databaseMs, files }) {
  const sorted = [...files].sort((a, b) => b.ms - a.ms);
  return {
    suite,
    startedAt: startedAt.toISOString(),
    machine: { cores: cpus().length, memoryGb: Math.round(totalmem() / 2 ** 30) },
    concurrency,
    totalSeconds: seconds(totalMs),
    build: build ? { seconds: seconds(build.ms), cached: build.cached } : null,
    databaseSeconds: databaseMs === undefined ? null : seconds(databaseMs),
    filesSeconds: seconds(sorted.reduce((sum, file) => sum + file.ms, 0)),
    files: sorted.map((file) => ({ file: file.file, seconds: seconds(file.ms), passed: file.passed, ...(file.failures && { failures: file.failures }) })),
  };
}

export function report(summary) {
  const { suite, totalSeconds, filesSeconds, build, databaseSeconds, concurrency, files } = summary;
  const parts = [
    `${suite}: ${totalSeconds} s in total`,
    build && `build ${build.seconds} s${build.cached ? ' (cached)' : ''}`,
    databaseSeconds !== null && `database ${databaseSeconds} s`,
    `${files.length} files with ${filesSeconds} s together`,
    concurrency && `${concurrency} at once`,
  ];
  const slowest = files.slice(0, SLOWEST).map((file) => `  ${String(file.seconds).padStart(6)} s  ${file.file}${file.passed ? '' : '  (failed)'}`);
  return [`\nTimes of ${parts.filter(Boolean).join(', ')}.`, ...(files.length > 1 ? [`Slowest test files:`, ...slowest] : [])].join('\n');
}

export function readSummaries(directory) {
  const names = existsSync(directory) ? readdirSync(directory).filter((name) => name.endsWith('.json')).sort() : [];
  return names.flatMap((name) => {
    try {
      return [{ name, ...JSON.parse(readFileSync(join(directory, name), 'utf8')) }];
    } catch {
      return [];
    }
  });
}

// Every test that failed in one of the runs, the most frequent failure first. `summaries` are sorted by age.
// The runs of a test are those that ran its file.
export function flakyReport(summaries) {
  const runs = new Map();
  const failures = new Map();
  for (const summary of summaries) {
    for (const { file, passed, failures: failed } of summary.files) {
      runs.set(file, (runs.get(file) ?? 0) + 1);
      // Summaries written before the failures were recorded only know that the file failed.
      for (const { test, message } of failed ?? (passed ? [] : [{ test: '(not recorded)', message: '' }])) {
        const key = `${file} › ${test}`;
        failures.set(key, { file, count: (failures.get(key)?.count ?? 0) + 1, message });
      }
    }
  }
  if (!failures.size) return `No failures in ${summaries.length} recorded runs.`;
  const rows = [...failures].sort(([a, x], [b, y]) => y.count - x.count || a.localeCompare(b));
  return [`Failures in ${summaries.length} recorded runs (failed/runs of the file):`,
    ...rows.map(([key, { file, count, message }]) => `  ${count}/${runs.get(file)}  ${key}${message ? `\n        ${message}` : ''}`)].join('\n');
}

// Writes the summary and drops all but the newest ones of its suite, so that runs of one suite never push out the
// times of another.
export function saveSummary(directory, summary) {
  mkdirSync(directory, { recursive: true });
  const stamp = summary.startedAt.replace(/[:.]/g, '-');
  const path = join(directory, `${stamp}-${summary.suite}.json`);
  writeFileSync(path, `${JSON.stringify(summary, null, 2)}\n`);
  // Names start with the time, so they sort by age.
  const summaries = readdirSync(directory).filter((name) => name.endsWith(`-${summary.suite}.json`)).sort();
  for (const name of summaries.slice(0, -KEPT_SUMMARIES)) rmSync(join(directory, name), { force: true });
  return path;
}
