// `npm run check:perf` calls this after every measurement, with the results of all runs so far.
// Exit code 0: the budgets hold. 1: violated. 2: measure once more (time or memory above the budget once).
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { knownDeviation, verdict, violations, type Result } from './evaluate';

async function main(files: string[]) {
  const results = await Promise.all(files.map(async (file) => JSON.parse(await readFile(file, 'utf8')) as Result));
  const runs = results.map(violations);
  const { status, failures } = verdict(runs);
  const describe = (subject: string, text: string) => `  ${subject.length > 80 ? `${subject.slice(0, 80)}...` : subject}: ${text}`;

  if (status !== 'again') {
    const known = runs.at(-1)!.filter(knownDeviation);
    if (known.length) console.log(`Known deviations, not counted:\n${known.map((v) => describe(v.subject, `${v.text} (${knownDeviation(v)})`)).join('\n')}`);
  }
  if (status === 'passed') console.log(`check:perf passed after ${runs.length} run(s).`);
  else if (status === 'failed') {
    console.error(`check:perf failed: ${failures.length} budget violation(s).\n${failures.map((v) => describe(v.subject, v.text)).join('\n')}`);
    console.error('Details: .cache/perf/report.md, budgets and method: docs/performance.md');
  } else {
    console.log(`Over budget in run ${runs.length}, measuring again:\n${runs.at(-1)!.map((v) => describe(v.subject, v.text)).join('\n')}`);
  }
  process.exitCode = status === 'passed' ? 0 : status === 'failed' ? 1 : 2;
}

void main(process.argv.slice(2));
