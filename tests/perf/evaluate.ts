// Compares one result of `npm run perf` with the budgets. The report of measure.ts and `npm run check:perf`
// (check.ts) use this, so both judge a value in the same way.
import type { AssetResult, VitalsResult } from './browser';
import { budgets, knownDeviations, knownScans, type TargetKind } from './budgets';
import type { BurstResult } from './chat-load';
import type { PresenceResult } from './presence-load';
import type { TabsResult } from './tab-load';

type TargetResult = { name: string; kind: TargetKind; status: number; bytes: number; medianMs: number; p95Ms: number;
  firstByteMedianMs: number; queries: { min: number; median: number; max: number }; queryMsMedian: number };
type QueryResult = { text: string; count: number; meanMs: number; maxMs: number; plan: string; sequentialScans: string[] };
export type Result = {
  measuredAt: string; machine: { cpu?: string; cores: number; memoryGb: number }; node: string;
  targets: TargetResult[]; assets: AssetResult[]; vitals: VitalsResult[]; chat: { clients: number; bursts: BurstResult[] }; presence: PresenceResult; tabs: TabsResult[];
  memory: { peakRequestsMb: number; afterLoadMb: number; growthMb: number };
  queries: QueryResult[];
  notMeasured: string[];
};

export type Violation = {
  // What the value belongs to (a target, view, query, "chat" or "memory") and which value it is.
  subject: string;
  metric: string;
  // Time and memory vary between runs: they fail only when 2 of 3 runs are over the budget.
  noisy: boolean;
  text: string;
};

// The sequential scans of a query that are findings: all but the ones listed in `knownScans`.
function unexpectedScans(query: Pick<QueryResult, 'text' | 'sequentialScans'>) {
  const known = knownScans.filter((entry) => query.text.startsWith(entry.query)).flatMap((entry) => entry.tables);
  return query.sequentialScans.filter((scan) => !known.includes(scan.split(' ')[0]!));
}

export function violations(result: Result): Violation[] {
  const found: Violation[] = [];
  const check = (subject: string, metric: string, value: number, budget: number, noisy: boolean) => {
    if (value > budget) found.push({ subject, metric, noisy, text: `${metric} ${value} > ${budget}` });
  };

  for (const target of result.targets) {
    const time = target.name === 'POST /login' ? budgets.time.login : budgets.time[target.kind];
    check(target.name, 'p95 ms', target.p95Ms, time.p95Ms, true);
    if ('medianMs' in time) check(target.name, 'median ms', target.medianMs, time.medianMs, true);
    check(target.name, 'queries', target.queries.max, budgets.queriesOf[target.name] ?? budgets.queries[target.kind], false);
    if (target.queries.min !== target.queries.max) {
      found.push({ subject: target.name, metric: 'queries vary', noisy: false, text: `queries vary (${target.queries.min} to ${target.queries.max})` });
    }
  }
  for (const entry of result.assets) {
    check(entry.name, 'JS KB', entry.scriptKb, budgets.assets.scriptKb, false);
    check(entry.name, 'specific JS KB', entry.specificKb, budgets.assets.specificScriptKb, false);
    check(entry.name, 'CSS KB', entry.styleKb, budgets.assets.styleKb, false);
  }
  for (const entry of result.vitals) {
    check(entry.name, 'LCP ms', entry.lcpMs, budgets.vitals.lcpMs, true);
    check(entry.name, 'INP ms', entry.inpMs, budgets.vitals.inpMs, true);
    check(entry.name, 'CLS', entry.cls, budgets.vitals.cls, true);
  }
  result.chat.bursts.forEach((burst, index) => {
    check(`chat burst ${index + 1}`, 'lost messages', burst.lost, 0, false);
    check(`chat burst ${index + 1}`, 'duplicated messages', burst.duplicated, 0, false);
    check(`chat burst ${index + 1}`, 'delivery p95 ms', burst.p95Ms, budgets.chat.p95Ms, true);
    check(`chat burst ${index + 1}`, 'delivery max ms', burst.maxMs, budgets.chat.maxMs, true);
  });
  const { presence } = result;
  check('presence', 'connections without the list', presence.connections - presence.lists, 0, false);
  check('presence', 'events while connecting', presence.connectEvents, budgets.presence.eventsPerWave, false);
  check('presence', 'events while disconnecting', presence.disconnectEvents, budgets.presence.eventsPerWave, false);
  check('presence', 'bytes of the largest event', presence.largestEventBytes, budgets.presence.bytesPerEvent, false);
  // Only the observer's own account stays.
  check('presence', 'accounts still online after disconnecting', Math.abs(presence.onlineAfterDisconnect - 1), 0, false);
  check('presence', 'accounts missing after connecting', presence.accounts - presence.onlineAfterConnect, 0, false);
  check('presence', 'RSS growth MB', presence.rssAfterMb - presence.rssBeforeMb, budgets.presence.growthMb, true);
  check('memory', 'peak RSS MB during the HTTP measurements', result.memory.peakRequestsMb, budgets.memory.peakRequestsMb, true);
  check('memory', 'RSS MB after the chat load', result.memory.afterLoadMb, budgets.memory.rssMb, true);
  check('memory', 'RSS growth MB', result.memory.growthMb, budgets.memory.growthMb, true);
  const { visibleRoom } = budgets.tabs;
  for (const entry of result.tabs) {
    const subject = `tabs ${entry.tabs} ${entry.situation}`;
    check(subject, 'lost messages', entry.lost, 0, false);
    check(subject, 'duplicated messages', entry.duplicated, 0, false);
    check(subject, 'failed requests', entry.requestErrors, 0, true);
    if (entry.tabs !== visibleRoom.tabs || entry.situation !== 'room') continue;
    check(subject, 'delivery p95 ms', entry.p95Ms, visibleRoom.p95Ms, true);
    check(subject, 'requests per tab and message', entry.requestsPerTabMessage, visibleRoom.requestsPerTabMessage, true);
  }
  for (const query of result.queries) {
    check(query.text, 'mean query ms', query.meanMs, budgets.query.meanMs, true);
    check(query.text, 'max query ms', query.maxMs, budgets.query.maxMs, true);
    for (const scan of unexpectedScans(query)) {
      found.push({ subject: query.text, metric: `sequential scan ${scan.split(' ')[0]}`, noisy: false, text: `sequential scan: ${scan}` });
    }
  }
  return found;
}

// The reason why a violation is accepted for now, if it is listed in `knownDeviations`.
export const knownDeviation = ({ subject, metric }: Violation) =>
  knownDeviations.find((entry) => entry.subject === subject && entry.metrics.includes(metric))?.reason;

const maxRuns = 3;

// The verdict after one to three runs. An exact violation fails at once; a time or memory violation fails when it
// appears in two runs. "again" asks for another run while a single appearance could still become the second one.
// Known deviations neither fail nor ask for another run.
export function verdict(all: Violation[][]): { status: 'passed' | 'failed' | 'again'; failures: Violation[] } {
  const runs = all.map((run) => run.filter((violation) => !knownDeviation(violation)));
  const exact = runs.flat().filter((violation) => !violation.noisy);
  const seen = new Map<string, { count: number; violation: Violation }>();
  for (const run of runs) {
    // A burst or view counts once per run, whichever values it exceeds.
    const inRun = new Map(run.filter((violation) => violation.noisy).map((violation) => [
      `${violation.subject.replace(/^chat burst \d+$/, 'chat')}\n${violation.metric}`, violation]));
    for (const [key, violation] of inRun) seen.set(key, { count: (seen.get(key)?.count ?? 0) + 1, violation });
  }
  const repeated = [...seen.values()].filter((entry) => entry.count >= 2).map((entry) => entry.violation);
  const failures = [...new Map([...exact, ...repeated].map((violation) => [`${violation.subject}\n${violation.metric}`, violation])).values()];
  if (failures.length) return { status: 'failed', failures };
  return { status: seen.size && runs.length < maxRuns ? 'again' : 'passed', failures: [] };
}
